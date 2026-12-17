import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const POLL_MS = 50
const SETTLE_MS = 1_500
const STORM_SWITCHES = 4
const COLOR_TOLERANCE = 24
const DPR = 2

// One distinct color per third of the image, sampled at nine cell centers.
const CELL_COLORS = [
  [220, 40, 40],
  [40, 200, 60],
  [40, 60, 220],
  [220, 200, 40],
  [210, 40, 190],
  [40, 200, 210],
  [240, 240, 240],
  [30, 30, 30],
  [130, 130, 130],
]

const SAMPLE_FRACTIONS = [1 / 6, 1 / 2, 5 / 6]

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function version(params) {
  const { id, parentId, label, file, width, height } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

async function gridPng(file, size) {
  const { width, height } = size
  const data = Buffer.alloc(width * height * 3)

  for (let y = 0; y < height; y += 1) {
    const row = Math.min(2, Math.floor((y * 3) / height))

    for (let x = 0; x < width; x += 1) {
      const column = Math.min(2, Math.floor((x * 3) / width))
      const color = CELL_COLORS[row * 3 + column]
      const offset = (y * width + x) * 3

      data[offset] = color[0]
      data[offset + 1] = color[1]
      data[offset + 2] = color[2]
    }
  }

  await sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(file)
}

/**
 * Seeds an original image and an upscaled version twice its size.
 */
async function seedVersions(server) {
  const record = await seedImage(server, `e2e blur preview box ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const originalId = randomUUID()
  const upscaleId = randomUUID()
  const upscaleFile = `${upscaleId}.png`

  await fs.mkdir(dir, { recursive: true })
  await gridPng(path.join(dir, upscaleFile), {
    width: output.width * 2,
    height: output.height * 2,
  })

  const versions = [
    version({
      id: originalId,
      parentId: null,
      label: 'Original',
      file: `images/${output.file}`,
      width: output.width,
      height: output.height,
    }),
    version({
      id: upscaleId,
      parentId: originalId,
      label: 'Upscale 2x',
      file: `edits/${record.id}/${upscaleFile}`,
      width: output.width * 2,
      height: output.height * 2,
    }),
  ]

  const coverId = versions[0].id

  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({ recordId: record.id, coverId, versions }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })

  return { record, outputId: output.id, coverId, upscaleId }
}

async function clickPoint(driver, point) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
}

async function openBlur(driver) {
  await driver.mouseClick('[role="dialog"] [aria-label="Tools"]')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const point = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((entry) => entry.innerText.trim() === 'Blur background')
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('The Tools menu has no Blur background item')
  }

  await clickPoint(driver, point)
  await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
}

async function switchVersion(driver, versionId) {
  await driver.focus(`[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]`)
  await driver.pressKey('Enter')
}

function isNear(pixel, target) {
  return pixel.every((channel, index) => {
    return Math.abs(channel - target[index]) <= COLOR_TOLERANCE
  })
}

function colorKey(pixel) {
  return pixel.map((channel) => String(Math.round(channel / 24))).join(',')
}

// A solid version keeps one color across all nine points, the grid keeps several.
function hasGridColors(expected) {
  return new Set(expected.map(colorKey)).size >= 4
}

/**
 * Nine cell centers read from the preview image itself, plus the box geometry.
 */
async function previewProbe(driver) {
  return driver.evaluate(`(async () => {
    const image = document.querySelector('[data-blur-preview]')
    const box = document.querySelector('[data-media-box]')
    if (image === null || box === null) return null
    if (!image.complete || image.naturalWidth === 0) return null
    const rect = image.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    const content = box.querySelector('[data-media-content]')
    const media = box.querySelector('img')
    const fractions = ${JSON.stringify(SAMPLE_FRACTIONS)}
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    const expected = []
    for (const fy of fractions) {
      for (const fx of fractions) {
        const point = ctx.getImageData(
          Math.min(canvas.width - 1, Math.floor(fx * canvas.width)),
          Math.min(canvas.height - 1, Math.floor(fy * canvas.height)),
          1,
          1,
        ).data
        expected.push([point[0], point[1], point[2]])
      }
    }
    return {
      count: document.querySelectorAll('[data-blur-preview]').length,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      box: { x: boxRect.x, y: boxRect.y, width: boxRect.width, height: boxRect.height },
      contentVisibility: content === null ? null : getComputedStyle(content).visibility,
      mediaVisibility: media === null ? null : getComputedStyle(media).visibility,
      expected,
    }
  })()`)
}

function assertBox(probe, label) {
  if (probe === null) {
    throw new Error(`${label} has no loaded preview`)
  }

  if (probe.count !== 1) {
    throw new Error(`${label} draws ${String(probe.count)} previews, expected one`)
  }

  for (const side of ['x', 'y', 'width', 'height']) {
    if (Math.abs(probe.rect[side] - probe.box[side]) > 1) {
      throw new Error(
        `${label} draws the preview off the media box: ${JSON.stringify(probe.rect)} vs ${JSON.stringify(probe.box)}`,
      )
    }
  }

  if (probe.contentVisibility !== 'hidden' || probe.mediaVisibility !== 'hidden') {
    throw new Error(`${label} keeps the media visible under the preview`)
  }

  if (!hasGridColors(probe.expected)) {
    throw new Error(`${label} shows another version's preview`)
  }
}

async function readRaw(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, info }
}

/**
 * Samples the nine cell centers from a DPR 2 screenshot and compares them to the preview.
 */
async function assertNinePoints(driver, probe, label) {
  // The floating tool panel covers the top right cell, so remove it for the pixels.
  await driver.evaluate(`(() => {
    const panel = document.querySelector('[data-blur-panel]')
    if (panel !== null) panel.remove()
  })()`)

  const file = await driver.captureScreenshot('blur-preview-box')
  const { data, info } = await readRaw(file)
  const windowWidth = await driver.evaluate('window.innerWidth')
  const imageScale = (info.width ?? 0) / windowWidth

  let index = 0

  for (const fy of SAMPLE_FRACTIONS) {
    for (const fx of SAMPLE_FRACTIONS) {
      const x = Math.round((probe.rect.x + fx * probe.rect.width) * imageScale)
      const y = Math.round((probe.rect.y + fy * probe.rect.height) * imageScale)
      const offset = (y * info.width + x) * info.channels
      const pixel = [data[offset], data[offset + 1], data[offset + 2]]
      const target = probe.expected[index]

      if (!isNear(pixel, target)) {
        throw new Error(
          `${label} shows a second image at point ${String(index)}: ${JSON.stringify(pixel)} not ${JSON.stringify(target)}`,
        )
      }

      index += 1
    }
  }
}

async function openSeeded(context, seeded) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`#history-item-${seeded.outputId} [role="button"]`)})`,
    WAIT_MS,
    'the seeded history tile',
  )
  await driver.mouseClick(`#history-item-${seeded.outputId} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"] [data-edit-version]').length === 2`,
    WAIT_MS,
    'the version rows',
  )
}

async function waitForSettledPreview(driver, versionId, label) {
  const deadline = Date.now() + SETTLE_MS

  while (Date.now() < deadline) {
    if (await driver.evaluate(`window.__e2e.exists('[data-blur-preview]')`)) {
      const probe = await previewProbe(driver)

      if (probe !== null && probe.count === 1 && hasGridColors(probe.expected)) {
        return probe
      }
    }

    await delay(POLL_MS)
  }

  throw new Error(`${label} never settled on one preview for ${versionId}`)
}

async function checkStage(context, seeded, label) {
  const { driver } = context

  await driver.waitFor(
    `document.querySelector('[role="dialog"] [data-version-stage]')?.getAttribute('data-version-stage') === ${JSON.stringify(seeded.upscaleId)}`,
    WAIT_MS,
    `${label} shows the upscaled version`,
  )

  await driver.setViewport(context.width, context.height, DPR)
  await driver.waitFor(
    `window.__e2e.exists('[data-blur-preview]')`,
    WAIT_MS,
    'the preview at DPR 2',
  )

  const probe = await waitForSettledPreview(driver, seeded.upscaleId, `${label} at DPR 2`)
  assertBox(probe, `${label} at DPR 2`)
  await assertNinePoints(driver, probe, label)
}

async function blurPreviewBox(context) {
  const { driver, server } = context
  const seeded = await seedVersions(server)

  await openSeeded(context, seeded)
  await switchVersion(driver, seeded.upscaleId)
  await openBlur(driver)
  await driver.waitFor(`window.__e2e.exists('[data-blur-preview]')`, WAIT_MS, 'the blur preview')

  await checkStage(context, seeded, 'blur/preview-box')
}

/**
 * A burst of version switches must still land on one preview inside the media box.
 */
async function blurPreviewBoxFastSwitch(context) {
  const { driver, server } = context
  const seeded = await seedVersions(server)

  await openSeeded(context, seeded)
  await switchVersion(driver, seeded.upscaleId)
  await openBlur(driver)
  await driver.waitFor(`window.__e2e.exists('[data-blur-preview]')`, WAIT_MS, 'the blur preview')

  for (let index = 0; index < STORM_SWITCHES; index += 1) {
    await switchVersion(driver, seeded.coverId)
    await switchVersion(driver, seeded.upscaleId)
  }

  await checkStage(context, seeded, 'blur/preview-box-fast-switch')
}

export const widths = [2560]

export const globs = [
  'src/features/history/list/HistoryModalMedia.tsx',
  'src/features/history/list/HistoryModalVersion.tsx',
  'src/features/history/list/HistoryModalStage.tsx',
  'src/features/history/list/FocusBandOverlay.tsx',
  'src/ui/MediaBox.tsx',
]

export const blurPreviewBoxCases = [
  {
    name: 'blur/preview-box',
    run: blurPreviewBox,
  },
  {
    name: 'blur/preview-box-fast-switch',
    run: blurPreviewBoxFastSwitch,
  },
]
