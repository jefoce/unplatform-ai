import fs from 'node:fs/promises'

import { gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const AUDIO = await fs.readFile(new URL('../../fixtures/media/sample.mp3', import.meta.url))

async function uploadFile(params) {
  const { server, name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }
}

async function openReferencePicker(driver) {
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    10_000,
    'the video references box',
  )
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.getAttribute('aria-label') === 'Add references' || node.innerText.trim().startsWith('Add references')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No add references control')
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Close picker"]')`,
    15_000,
    'the references picker',
  )
}

function iconExpression(label) {
  const selector = `[aria-label="Preview ${label}"]`

  return `(() => {
    const button = document.querySelector(${JSON.stringify(selector)})
    if (button === null) return null
    const icon = button.querySelector('svg')
    if (icon === null) return null
    const rect = icon.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`
}

function sameBox(before, after) {
  const keys = ['x', 'y', 'width', 'height']

  return keys.every((key) => {
    return Math.abs(before[key] - after[key]) < 0.01
  })
}

async function pickerTileCase(context) {
  const { driver, server, width } = context

  await uploadFile({ server, name: 'picker.png', type: 'image/png', bytes: IMAGE })
  await uploadFile({ server, name: 'picker.mp4', type: 'video/mp4', bytes: VIDEO })
  await uploadFile({ server, name: 'picker.mp3', type: 'audio/mpeg', bytes: AUDIO })

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await openReferencePicker(driver)

  for (const name of ['picker.png', 'picker.mp4', 'picker.mp3']) {
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[aria-label="Preview ${name}"]`)})`,
      15_000,
      `the ${name} preview control`,
    )
  }

  const deleteCounts = await driver.evaluate(`(() => {
    return window.__e2e.all('[data-upload-id]').map((tile) => {
      return tile.querySelectorAll('[aria-label="Delete upload"]').length
    })
  })()`)

  if (deleteCounts.length < 3 || deleteCounts.some((count) => count !== 1)) {
    throw new Error(`Delete controls per tile ${JSON.stringify(deleteCounts)}, expected one each`)
  }

  await driver.hover('[aria-label="picker.png"]')
  await driver.waitFor(
    `Number(getComputedStyle(document.querySelector('[aria-label="Preview picker.png"]')).opacity) > 0.9`,
    10_000,
    'the revealed picker preview',
  )

  const before = await driver.evaluate(iconExpression('picker.png'))

  if (before === null) {
    throw new Error('No picker preview icon')
  }

  await driver.hover('[aria-label="Preview picker.png"]')
  await new Promise((resolve) => {
    setTimeout(resolve, 150)
  })

  const after = await driver.evaluate(iconExpression('picker.png'))

  if (after === null || !sameBox(before, after)) {
    throw new Error(`Picker icon moved ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  }

  console.log(
    `# picker icon ${String(width)} before ${JSON.stringify(before)} after ${JSON.stringify(after)}`,
  )
  console.log(`# screenshot ${await driver.captureScreenshot(`picker-tile-${String(width)}`)}`)

  await driver.clickLabel('Preview picker.mp3')
  await driver.waitFor(`window.__e2e.exists('[aria-label="Close"]')`, 15_000, 'the audio preview')
}

export const widths = [1440, 2560]

export const globs = ['src/features/media-picker/**']

export const pickerTileCases = [
  {
    name: 'picker-tile/actions',
    run: pickerTileCase,
  },
]
