// @ts-check
import '../onnx/early-priority.mjs'

import { decodeUpscale, encodeRaw, readMetadata } from '../onnx/image-decode.mjs'
import { createGrader } from './engine/grader.mjs'

/**
 * @typedef {import('./engine/settings.mjs').GradeSettings} GradeSettings
 * @typedef {{ type: 'open', id: number, width: number, height: number, channels: 3 | 4, settings: GradeSettings }} OpenMessage
 * @typedef {{ type: 'frame', id: number, frame: number, data: Uint8Array }} FrameMessage
 * @typedef {{ type: 'image', id: number, sourcePath: string, maxImagePixels: number, settings: GradeSettings }} ImageMessage
 */

/** @type {((message: FrameMessage) => void) | null} */
let gradeFrame = null

/**
 * @param {unknown} message
 * @returns {void}
 */
function reply(message) {
  if (!process.connected) {
    process.exit(0)
  }

  process.send?.(message)
}

/**
 * Prepares one video. Every frame that follows has this size.
 * @param {OpenMessage} message
 * @returns {void}
 */
function openVideo(message) {
  const { width, height, channels, settings } = message
  const grader = createGrader({ width, height, channels })

  gradeFrame = ({ data, frame }) => {
    grader.render({ source: data, out: data, settings, frame })
  }
}

/**
 * @param {string | undefined} format
 * @returns {'png' | 'jpeg' | 'webp'}
 */
function outputFormat(format) {
  if (format === 'png' || format === 'webp') {
    return format
  }

  return 'jpeg'
}

/**
 * Decodes, grades and encodes one picture in the format it came in.
 * @param {ImageMessage} message
 * @returns {Promise<object>}
 */
async function gradeImage(message) {
  const { sourcePath, maxImagePixels, settings } = message
  const { format } = await readMetadata(sourcePath, maxImagePixels)
  const image = await decodeUpscale(sourcePath, maxImagePixels)
  const pixels = new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.length)
  const { width, height, channels, hasAlpha } = image

  createGrader({ width, height, channels }).render({
    source: pixels,
    out: pixels,
    settings,
    frame: 0,
  })

  // A see-through picture never becomes a JPEG.
  const target = hasAlpha && outputFormat(format) === 'jpeg' ? 'png' : outputFormat(format)
  const encoded = await encodeRaw(image.data, width, height, channels, target)

  return { data: encoded.data, ext: encoded.ext, width, height, hasAlpha }
}

/**
 * @param {OpenMessage | FrameMessage | ImageMessage} message
 * @returns {Promise<object>}
 */
async function handle(message) {
  if (message.type === 'open') {
    openVideo(message)

    return {}
  }

  if (message.type === 'image') {
    return gradeImage(message)
  }

  if (gradeFrame === null) {
    throw new Error('A frame arrived before its video')
  }

  gradeFrame(message)

  return { data: message.data }
}

process.on('message', (/** @type {any} */ message) => {
  if (message?.type === 'close') {
    process.exit(0)
  }

  handle(message).then(
    (result) => {
      reply({ ...result, id: message.id, rss: process.memoryUsage().rss })
    },
    (error) => {
      reply({ id: message.id, error: error instanceof Error ? error.message : String(error) })
    },
  )
})

process.on('disconnect', () => {
  process.exit(0)
})

reply({ type: 'ready', tool: 'grade' })
