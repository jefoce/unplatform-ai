import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { compositeFor } from '@/server/jobs/image-mask-composite'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { buildFinalMask } from '@/server/tools/mask/post-process'

import { imageRecord } from './helpers/image-record'

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Rgba {
  data: Buffer
  width: number
  height: number
}

interface SolidParams {
  width: number
  height: number
  rgb: [number, number, number]
}

let root = ''

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-composite-'))
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function maskRecord() {
  return imageRecord({
    input: {
      presetId: SEEDREAM_5_FLASH.id,
      maskMode: { transport: 'guide', regions: [], feather: 0 },
    },
  })
}

function solid(params: SolidParams): Promise<Buffer> {
  const { width, height, rgb } = params
  const [r, g, b] = rgb

  return sharp({ create: { width, height, channels: 4, background: { r, g, b, alpha: 1 } } })
    .png()
    .toBuffer()
}

function solidJpeg(params: SolidParams): Promise<Buffer> {
  const { width, height, rgb } = params
  const [r, g, b] = rgb

  return sharp({ create: { width, height, channels: 4, background: { r, g, b, alpha: 1 } } })
    .jpeg({ quality: 90 })
    .toBuffer()
}

async function maskPng(params: { width: number; height: number; rect: Rect }): Promise<Buffer> {
  const { width, height, rect } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const offset = (y * width + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

async function quadrants(size: number): Promise<Buffer> {
  const data = Buffer.alloc(size * size * 4)

  const colors: Array<[number, number, number]> = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
  ]

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y < size / 2 ? 0 : 2) + (x < size / 2 ? 0 : 1)
      const [r, g, b] = colors[index] ?? [0, 0, 0]
      const offset = (y * size + x) * 4

      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toBuffer()
}

async function rgba(input: Buffer | string): Promise<Rgba> {
  const { data, info } = await sharp(input)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

function pixel(image: Rgba, x: number, y: number): [number, number, number, number] {
  const offset = (y * image.width + x) * 4

  return [
    image.data[offset] ?? 0,
    image.data[offset + 1] ?? 0,
    image.data[offset + 2] ?? 0,
    image.data[offset + 3] ?? 255,
  ]
}

function expectNear(actual: [number, number, number, number], expected: number[], max = 8): void {
  for (const channel of [0, 1, 2]) {
    expect(Math.abs((actual[channel] ?? 0) - (expected[channel] ?? 0))).toBeLessThanOrEqual(max)
  }
}

async function writeFile(name: string, bytes: Buffer): Promise<string> {
  const file = path.join(root, name)

  await fs.writeFile(file, bytes)

  return file
}

async function readMask(name: string): Promise<{ png: Buffer }> {
  return { png: await fs.readFile(path.join(import.meta.dirname, 'fixtures', 'mask-guide', name)) }
}

async function maskUnion(masks: readonly { png: Buffer }[], size: Rgba): Promise<Uint8Array> {
  const out = new Uint8Array(size.width * size.height)

  for (const mask of masks) {
    const data = await sharp(mask.png).greyscale().raw().toBuffer()

    for (const [index, value] of data.entries()) {
      out[index] = Math.max(out[index] ?? 0, value)
    }
  }

  return out
}

describe('guide mask composite', () => {
  it('colour-matches the guide result to the base and keeps outside pixels', async () => {
    const base = await solid({ width: 64, height: 64, rgb: [100, 150, 200] })
    const sourceFile = await writeFile('guide-base.png', base)
    const result = await solid({ width: 64, height: 64, rgb: [240, 20, 30] })

    const mask = await maskPng({
      width: 64,
      height: 64,
      rect: { x: 8, y: 8, width: 16, height: 16 },
    })

    const out = await compositeFor({
      record: maskRecord(),
      bytes: result,
      sourceFile,
      masks: [{ png: mask }],
      featherPx: 0,
    })

    const image = await rgba(out)

    expect(image.width).toBe(64)
    expect(image.height).toBe(64)
    expect(pixel(image, 0, 0)).toEqual([100, 150, 200, 255])
    // A flat result is one colour, so the affine fit lands it on the base.
    expectNear(pixel(image, 10, 10), [100, 150, 200], 4)
  })

  it('removes a lossy tint and keeps outside pixels', async () => {
    const base = await solid({ width: 64, height: 64, rgb: [20, 40, 60] })
    const sourceFile = await writeFile('guide-lossy-base.png', base)
    const result = await solidJpeg({ width: 64, height: 64, rgb: [250, 10, 20] })

    const mask = await maskPng({
      width: 64,
      height: 64,
      rect: { x: 8, y: 8, width: 16, height: 16 },
    })

    const out = await compositeFor({
      record: maskRecord(),
      bytes: result,
      sourceFile,
      masks: [{ png: mask }],
      featherPx: 0,
    })

    const image = await rgba(out)

    expect(pixel(image, 0, 0)).toEqual([20, 40, 60, 255])
    expectNear(pixel(image, 10, 10), [20, 40, 60], 8)
  })
})

describe('native mask composite', () => {
  it('scales another aspect result into the area box', async () => {
    const width = 320
    const height = 180
    const rect = { x: 80, y: 40, width: 80, height: 80 }
    const base = await solid({ width, height, rgb: [10, 20, 30] })
    const sourceFile = await writeFile('native-base.png', base)
    const result = await quadrants(100)
    const mask = await maskPng({ width, height, rect })

    const out = await compositeMaskResult({
      sourceFile,
      result,
      masks: [{ png: mask }],
      featherPx: 0,
    })

    const image = await rgba(out)

    expect(image.width).toBe(width)
    expect(image.height).toBe(height)
    expect(pixel(image, 0, 0)).toEqual([10, 20, 30, 255])
    expectNear(pixel(image, rect.x + 10, rect.y + 10), [255, 0, 0])
    expectNear(pixel(image, rect.x + 70, rect.y + 10), [0, 255, 0])
    expectNear(pixel(image, rect.x + 10, rect.y + 70), [0, 0, 255])
    expectNear(pixel(image, rect.x + 70, rect.y + 70), [255, 255, 0])
  })

  it('converts an embedded Display P3 profile to sRGB outside the mask', async () => {
    const p3 = await fs.readFile(new URL('./fixtures/mask/p3-base.jpg', import.meta.url))
    const sourceFile = await writeFile('p3-base.jpg', p3)
    const result = await solid({ width: 64, height: 64, rgb: [30, 220, 40] })

    const mask = await maskPng({
      width: 64,
      height: 64,
      rect: { x: 8, y: 8, width: 16, height: 16 },
    })

    const out = await compositeMaskResult({
      sourceFile,
      result,
      masks: [{ png: mask }],
      featherPx: 0,
    })

    const image = await rgba(out)
    const reference = await rgba(await sharp(p3).toColourspace('srgb').png().toBuffer())
    const rawP3 = await rgba(await sharp(p3, { ignoreIcc: true }).png().toBuffer())

    expect(pixel(image, 0, 0).slice(0, 3)).toEqual(pixel(reference, 0, 0).slice(0, 3))
    expect(pixel(image, 0, 0).slice(0, 3)).not.toEqual(pixel(rawP3, 0, 0).slice(0, 3))
  })
})

describe('recorded guide result', () => {
  it('keeps the recorded base outside the area for a square result', async () => {
    const sourceFile = path.join(import.meta.dirname, 'fixtures', 'mask-guide', 'source.png')

    const masks = [await readMask('mask-1.png'), await readMask('mask-2.png')]
    const result = await solid({ width: 72, height: 72, rgb: [235, 167, 64] })

    const out = await compositeMaskResult({
      sourceFile,
      result,
      masks,
      featherPx: 0,
      isGuide: true,
    })

    const [image, base] = await Promise.all([rgba(out), rgba(sourceFile)])
    const area = await maskUnion(masks, image)
    const model = await rgba(
      await sharp(result)
        .resize({ width: base.width, height: base.height, fit: 'fill' })
        .png()
        .toBuffer(),
    )
    fitModelColour({ source: base, model, area, isFullFrame: true })
    const final = buildFinalMask({ source: base, model, area, isFullFrame: true })
    const changed: string[] = []

    for (const [index, value] of final.entries()) {
      if (value !== 0) {
        continue
      }

      const x = index % image.width
      const y = Math.floor(index / image.width)

      if (pixel(image, x, y).slice(0, 3).join() !== pixel(base, x, y).slice(0, 3).join()) {
        changed.push(`${x},${y}`)
      }
    }

    expect(changed).toEqual([])
  })
})
