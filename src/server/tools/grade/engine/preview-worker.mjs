// @ts-check
import { createGrader } from './grader.mjs'
import { pictureStats } from './stats.mjs'
import { buildTable } from './table.mjs'

/**
 * Browser worker behind the Grade editor. It runs the same modules as the render.
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 * @typedef {{ width: number, height: number, source: Uint8Array, grader: ReturnType<typeof createGrader> }} Picture
 * @typedef {{ type: 'set', name: string, width: number, height: number, data: ArrayBuffer }} SetMessage
 * @typedef {{ type: 'render', id: number, name: string, settings: GradeSettings, frame: number }} RenderMessage
 * @typedef {{ type: 'stats', id: number, data: ArrayBuffer }} StatsMessage
 * @typedef {{ type: 'table', id: number, settings: GradeSettings }} TableMessage
 */

/** @type {any} */
const scope = globalThis

/** @type {Map<string, Picture>} */
const pictures = new Map()

/**
 * @param {SetMessage} message
 * @returns {void}
 */
function setPicture(message) {
  const { name, width, height } = message
  const current = pictures.get(name)
  const isSameSize = current?.width === width && current.height === height
  const grader = isSameSize ? current.grader : createGrader({ width, height, channels: 4 })

  pictures.set(name, { width, height, source: new Uint8Array(message.data), grader })
}

/**
 * @param {RenderMessage} message
 * @returns {void}
 */
function render(message) {
  const picture = pictures.get(message.name)

  if (picture === undefined) {
    throw new Error('The preview picture is missing')
  }

  const { width, height, source, grader } = picture
  const out = new Uint8Array(source.length)

  grader.render({ source, out, settings: message.settings, frame: message.frame })
  scope.postMessage({ id: message.id, width, height, data: out.buffer }, [out.buffer])
}

/**
 * The color table alone, for a preview that draws on the graphics chip.
 * @param {TableMessage} message
 * @returns {void}
 */
function sendTable(message) {
  const { buffer } = buildTable(message.settings)

  scope.postMessage({ id: message.id, data: buffer }, [buffer])
}

/**
 * @param {SetMessage | RenderMessage | StatsMessage | TableMessage} message
 * @returns {void}
 */
function handle(message) {
  if (message.type === 'set') {
    setPicture(message)
  }

  if (message.type === 'render') {
    render(message)
  }

  if (message.type === 'table') {
    sendTable(message)
  }

  if (message.type === 'stats') {
    scope.postMessage({ id: message.id, stats: pictureStats(new Uint8Array(message.data), 4) })
  }
}

scope.addEventListener('message', (/** @type {any} */ event) => {
  try {
    handle(event.data)
  } catch (error) {
    scope.postMessage({
      id: event.data.id,
      error: error instanceof Error ? error.message : String(error),
    })
  }
})

scope.postMessage('ready')
