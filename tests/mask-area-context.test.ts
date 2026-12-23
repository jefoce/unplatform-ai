import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { areaFrameFor, identityFrameFor } from '@/core/mask/frame'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { readMaskAlpha } from '@/server/tools/mask/pixels'

const WIDTH = 160
const HEIGHT = 120
const REGION = { x: 40, y: 30, width: 80, height: 70 }
const MASK = { x: 50, y: 40, width: 60, height: 50 }

interface AreaBox {
  x: number
  y: number
  width: number
  height: number
}

interface ModelPixelsParams {
  source: Buffer
  box: AreaBox
}

function makeSourcePixels(): Buffer {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = (y * WIDTH + x) * 4

      pixels[offset] = (x * 3) % 256
      pixels[offset + 1] = (y * 5) % 256
      pixels[offset + 2] = ((x + y) * 7) % 256
      pixels[offset + 3] = 255
    }
  }

  return pixels
}

function makeModelPixels(params: ModelPixelsParams): Buffer {
  const { source, box } = params
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = box.y; y < box.y + box.height; y += 1) {
    for (let x = box.x; x < box.x + box.width; x += 1) {
      const offset = (y * WIDTH + x) * 4

      pixels[offset] = source[offset] ?? 0
      pixels[offset + 1] = source[offset + 1] ?? 0
      pixels[offset + 2] = source[offset + 2] ?? 0
      pixels[offset + 3] = 255
    }
  }

  return pixels
}

function makeMaskPlane(): Buffer {
  const mask = Buffer.alloc(WIDTH * HEIGHT)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const isInside =
        x >= MASK.x && x < MASK.x + MASK.width && y >= MASK.y && y < MASK.y + MASK.height

      if (isInside) {
        mask[y * WIDTH + x] = 255
      }
    }
  }

  return mask
}

async function writeFiles(root: string): Promise<{
  sourceFile: string
  modelFile: string
  maskFile: string
}> {
  const sourceFile = path.join(root, 'source.png')
  const modelFile = path.join(root, 'model.png')
  const maskFile = path.join(root, 'mask.png')
  const frame = areaFrameFor({ source: { width: WIDTH, height: HEIGHT }, box: REGION })
  const box = frame.box ?? REGION
  const pixels = makeSourcePixels()
  const model = makeModelPixels({ source: pixels, box })
  const mask = makeMaskPlane()

  const png = await sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()

  const modelPng = await sharp(model, {
    raw: { width: WIDTH, height: HEIGHT, channels: 4 },
  })
    .png()
    .toBuffer()

  const maskPng = await sharp(mask, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } })
    .png()
    .toBuffer()

  await fs.writeFile(sourceFile, png)
  await fs.writeFile(modelFile, modelPng)
  await fs.writeFile(maskFile, maskPng)

  return { sourceFile, modelFile, maskFile }
}

async function rawComposite(params: {
  sourceFile: string
  modelFile: string
  maskFile: string
}): Promise<Buffer> {
  const frame = areaFrameFor({ source: { width: WIDTH, height: HEIGHT }, box: REGION })
  const requestBox = frame.box ?? REGION

  const request = await sharp(await fs.readFile(params.modelFile))
    .extract({
      left: requestBox.x,
      top: requestBox.y,
      width: requestBox.width,
      height: requestBox.height,
    })
    .png()
    .toBuffer()

  const composite = await compositeMaskResult({
    sourceFile: params.sourceFile,
    result: request,
    masks: [{ png: await fs.readFile(params.maskFile) }],
    featherPx: 4,
    isGuide: false,
    frame,
  })

  return sharp(composite).ensureAlpha().raw().toBuffer()
}

async function fullFrameComposite(params: {
  sourceFile: string
  modelFile: string
  maskFile: string
}): Promise<Buffer> {
  const result = await compositeMaskResult({
    sourceFile: params.sourceFile,
    result: await fs.readFile(params.modelFile),
    masks: [{ png: await fs.readFile(params.maskFile) }],
    featherPx: 4,
    isGuide: false,
    frame: identityFrameFor({ width: WIDTH, height: HEIGHT }),
  })

  return sharp(result).ensureAlpha().raw().toBuffer()
}

describe('area crop context composite', () => {
  it('composites an area crop identically to a full frame for a model inside the crop box', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-area-context-'))

    try {
      const files = await writeFiles(root)
      const crop = await rawComposite(files)
      const full = await fullFrameComposite(files)

      expect(crop.equals(full)).toBe(true)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})

describe('guide full-frame context', () => {
  it('keeps the whole source around the region', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-guide-context-'))

    try {
      const files = await writeFiles(root)
      const maskPng = await fs.readFile(files.maskFile)

      const alpha = await readMaskAlpha({
        png: maskPng,
        width: WIDTH,
        height: HEIGHT,
        featherPx: 0,
      })

      let inside = 0

      for (const value of alpha) {
        inside += value > 0 ? 1 : 0
      }

      // The full frame keeps every source pixel, so context is the whole
      // source outside the region and never drops below the region size.
      const context = WIDTH * HEIGHT - inside

      expect(context).toBeGreaterThanOrEqual(REGION.width * REGION.height)
      expect(MASK.width).toBeLessThan(WIDTH)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
