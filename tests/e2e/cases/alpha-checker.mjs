import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const COLOR_TOLERANCE = 5

function parseHex(hex) {
  const value = hex.replace('#', '')

  return [0, 2, 4].map((offset) => {
    return Number.parseInt(value.slice(offset, offset + 2), 16)
  })
}

function matchesTolerance(pixel, target) {
  return pixel.every((channel, index) => {
    return Math.abs(channel - target[index]) <= COLOR_TOLERANCE
  })
}

async function checkerColors(driver) {
  const tokens = await driver.evaluate(`(() => {
    const style = getComputedStyle(document.documentElement)
    return {
      surface: style.getPropertyValue('--color-surface-2').trim(),
      page: style.getPropertyValue('--color-page-2').trim(),
    }
  })()`)

  return { surface: parseHex(tokens.surface), page: parseHex(tokens.page) }
}

const SAMPLE_SIDE = 32

function sampleBox(rect) {
  const inset = Math.min(2, rect.width / 4, rect.height / 4)

  return {
    x: Math.round(rect.x + inset),
    y: Math.round(rect.y + inset),
    width: Math.max(1, Math.min(SAMPLE_SIDE, Math.round(rect.width - inset * 2))),
    height: Math.max(1, Math.min(SAMPLE_SIDE, Math.round(rect.height - inset * 2))),
    scale: 1,
  }
}

async function readStrip(driver, rect) {
  const clip = sampleBox(rect)
  const shot = await driver.send('Page.captureScreenshot', { format: 'png', clip })
  const { data, info } = await sharp(Buffer.from(shot.data, 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true })
  const pixels = []

  for (let offset = 0; offset < data.length; offset += info.channels) {
    pixels.push([data[offset], data[offset + 1], data[offset + 2]])
  }

  return pixels
}

async function sampledColors(driver, rect) {
  const colors = await checkerColors(driver)
  const pixels = await readStrip(driver, rect)
  const hasSurface = pixels.some((pixel) => {
    return matchesTolerance(pixel, colors.surface)
  })
  const hasPage = pixels.some((pixel) => {
    return matchesTolerance(pixel, colors.page)
  })

  return { hasSurface, hasPage }
}

export async function assertChecker(driver, label, rect) {
  const { hasSurface, hasPage } = await sampledColors(driver, rect)

  if (!hasSurface || !hasPage) {
    throw new Error(
      `${label} shows no checkerboard at ${String(rect.width)}x${String(rect.height)} (surface ${String(hasSurface)}, page ${String(hasPage)})`,
    )
  }

  console.log(`# checker ${label} surface ${String(hasSurface)} page ${String(hasPage)}`)
}

export async function assertNoChecker(driver, label, rect) {
  const { hasSurface, hasPage } = await sampledColors(driver, rect)

  if (hasSurface && hasPage) {
    throw new Error(
      `${label} alternates like a checker at ${String(rect.width)}x${String(rect.height)}`,
    )
  }
}

export async function hasCheckerNode(driver, scope) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(scope)})
    if (node === null) return false
    return node.querySelector('[data-alpha-checker]') !== null
  })()`)
}

export function rectOf(driver, selector) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

export async function seedAlpha(context) {
  const { server } = context
  const record = await seedImage(server, `e2e alpha ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const rootId = randomUUID()
  const editedId = randomUUID()
  const editedFile = `${editedId}.png`
  const centerWidth = Math.max(24, Math.round(output.width * 0.14))
  const centerHeight = Math.max(24, Math.round(output.height * 0.14))

  await fs.mkdir(dir, { recursive: true })

  const center = await sharp({
    create: {
      width: centerWidth,
      height: centerHeight,
      channels: 4,
      background: { r: 214, g: 62, b: 62, alpha: 1 },
    },
  })
    .png()
    .toBuffer()

  await sharp({
    create: {
      width: output.width,
      height: output.height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: center,
        left: Math.round((output.width - centerWidth) / 2),
        top: Math.round((output.height - centerHeight) / 2),
      },
    ])
    .png()
    .toFile(path.join(dir, editedFile))

  const stack = {
    recordId: record.id,
    coverId: editedId,
    versions: [
      {
        id: rootId,
        parentId: null,
        toolId: 'upscale',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
      {
        id: editedId,
        parentId: rootId,
        toolId: 'upscale',
        file: `edits/${record.id}/${editedFile}`,
        width: output.width,
        height: output.height,
        hasAlpha: true,
        label: 'Cutout',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: editedId }),
  })

  return { record, output, rootId, editedId }
}

async function checkerEverywhere(context) {
  const { driver, width } = context
  const { output } = await seedAlpha(context)
  const tile = `#history-item-${output.id}`
  const cardImage = `${tile} img:not([aria-hidden="true"])`

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the alpha tile')
  await driver.waitFor(
    `(() => { const img = document.querySelector(${JSON.stringify(cardImage)}); return img !== null && img.complete && img.naturalWidth > 0 && img.style.opacity !== '0' })()`,
    WAIT_MS,
    'the loaded alpha card',
  )

  await driver.captureScreenshot(`alpha-card-${String(width)}`)
  await assertChecker(driver, 'card', await rectOf(driver, cardImage))

  await driver.click(`${tile} [aria-label="Open image details"]`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await driver.waitFor(
    `(() => { const imgs = [...document.querySelectorAll('[role="dialog"] img:not([aria-hidden="true"])')]; return imgs.some((img) => img.complete && img.naturalWidth > 0) })()`,
    WAIT_MS,
    'the loaded viewer image',
  )

  const viewerImage = '[role="dialog"] [data-zoom-content] img:not([aria-hidden="true"])'
  await assertChecker(driver, 'viewer', await rectOf(driver, viewerImage))

  const thumb = '[data-version-thumb] [data-alpha-checker]'
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(thumb)})`, WAIT_MS, 'the alpha thumb')
  await driver.waitFor(
    `(() => { const box = document.querySelector(${JSON.stringify(thumb)}).closest('[data-version-thumb]'); const img = box.querySelector('img'); return img !== null && img.complete && img.naturalWidth > 0 && img.style.opacity !== '0' })()`,
    WAIT_MS,
    'the loaded alpha thumb',
  )

  await driver.captureScreenshot(`alpha-viewer-${String(width)}`)
  await assertChecker(driver, 'version thumb', await rectOf(driver, thumb))
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**', 'src/features/viewers/**']

export const alphaCheckerCases = [
  {
    name: 'history/alpha-checker-card-viewer-thumb',
    run: checkerEverywhere,
  },
]
