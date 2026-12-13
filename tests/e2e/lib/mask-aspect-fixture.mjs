import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { TEMP_BASE } from './cdp.mjs'

export const MASK_ASPECT_SOURCE_PROMPT = 'e2e mask aspect source'
export const MASK_ASPECT_SOURCE = { width: 1568, height: 672 }
export const MASK_ASPECT_MODEL = { width: 1360, height: 768 }

// The marker sits on the horizontal stroke the case paints at y = 0.3.
const MARKER = { x: 0.4, y: 0.3, size: 100 }

async function sourcePng() {
  const { width, height } = MASK_ASPECT_SOURCE
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const t = x / width
      data[offset] = Math.round(40 + t * 50)
      data[offset + 1] = Math.round(55 + t * 45)
      data[offset + 2] = Math.round(80 + t * 40)
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

async function modelPng() {
  const source = await sourcePng()
  const { width, height } = MASK_ASPECT_MODEL
  const scaledHeight = Math.round((width * MASK_ASPECT_SOURCE.height) / MASK_ASPECT_SOURCE.width)
  const padY = Math.floor((height - scaledHeight) / 2)
  const content = await sharp(source)
    .resize({ width, height: scaledHeight, fit: 'fill' })
    .png()
    .toBuffer()
  const markerSize = Math.round((MARKER.size * width) / MASK_ASPECT_SOURCE.width)
  const markerX = Math.round(MARKER.x * width) - Math.floor(markerSize / 2)
  const markerY = padY + Math.round(MARKER.y * scaledHeight) - Math.floor(markerSize / 2)
  const marker = await sharp({
    create: {
      width: markerSize,
      height: markerSize,
      channels: 4,
      background: { r: 250, g: 230, b: 40, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
  const bars = await sharp(content)
    .extend({
      top: padY,
      bottom: height - scaledHeight - padY,
      left: 0,
      right: 0,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    })
    .png()
    .toBuffer()

  return sharp(bars)
    .composite([{ input: marker, left: markerX, top: markerY }])
    .png()
    .toBuffer()
}

/**
 * One storage root and demo fixture that returns the 7:3 source for its prompt.
 * The mask run gets the 16:9 padded model from E2E_MOCK_IMAGE_FIXTURE.
 */
export async function buildMaskAspectRoot(width) {
  const dir = await fs.mkdtemp(path.join(TEMP_BASE, `mask-aspect-${String(width)}-`))
  const storageRoot = path.join(dir, 'storage')
  const fixturesDir = path.join(storageRoot, 'fixtures')
  const fixturesFile = path.join(dir, 'fixtures.json')
  const modelFile = path.join(dir, 'model.png')

  await fs.mkdir(fixturesDir, { recursive: true })
  await fs.writeFile(path.join(fixturesDir, 'source.png'), await sourcePng())
  await fs.writeFile(modelFile, await modelPng())

  const fixtures = {
    version: 1,
    settings: { secrets: {} },
    generations: [
      {
        kind: 'image',
        match: { presetId: 'gemini-nano-banana-2.1', prompt: MASK_ASPECT_SOURCE_PROMPT },
        output: { images: ['fixtures/source.png'] },
        timeline: { pendingMs: 0, runningMs: 0 },
      },
    ],
    tools: [],
    customEndpoint: {
      badge: 'DEMO',
      title: 'Demo',
      models: [{ kind: 'image', presetId: 'sdxl-image', title: 'SDXL' }],
      runs: [],
    },
    uploads: [],
  }

  await fs.writeFile(fixturesFile, `${JSON.stringify(fixtures, null, 2)}\n`)

  return { storageRoot, fixturesFile, modelFile }
}
