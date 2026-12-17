import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  ALIGN_MAX_RING_DELTA_E,
  ensureAligned,
  MaskAlignmentError,
  ringDeltaE,
} from '@/server/tools/mask/align-guard'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

const SOURCE_WIDTH = 210
const SOURCE_HEIGHT = 90
const PAD_Y = 14
const FRAME_HEIGHT = SOURCE_HEIGHT + PAD_Y * 2

interface StripeParams {
  width: number
  height: number
  padY: number
}

/**
 * Left half red, right half blue, with the requested pad bars at top and
 * bottom. The source stripe is shifted down by the pad.
 */
function stripe(params: StripeParams): Buffer {
  const { width, height, padY } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4
      const isStripe = y >= padY && y < height - padY
      const isRed = isStripe && x < width / 2

      data[index] = isRed ? 200 : 0
      data[index + 1] = 0
      data[index + 2] = isStripe && !isRed ? 200 : 0
      data[index + 3] = 255
    }
  }

  return data
}

async function pngOf(params: { width: number; height: number; data: Buffer }): Promise<Buffer> {
  return sharp(params.data, {
    raw: { width: params.width, height: params.height, channels: 4 },
  })
    .png()
    .toBuffer()
}

async function maskPng(): Promise<Buffer> {
  const width = SOURCE_WIDTH
  const height = SOURCE_HEIGHT
  const alpha = Buffer.alloc(width * height)

  for (let y = 10; y < 40; y += 1) {
    for (let x = 10; x < 40; x += 1) {
      alpha[y * width + x] = 255
    }
  }

  return sharp(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer()
}

async function composite() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-framing-'))
  const sourceFile = path.join(root, 'source.png')
  const sourceData = stripe({ width: SOURCE_WIDTH, height: SOURCE_HEIGHT, padY: 0 })
  const modelData = stripe({ width: SOURCE_WIDTH, height: FRAME_HEIGHT, padY: PAD_Y })

  await fs.writeFile(
    sourceFile,
    await pngOf({ width: SOURCE_WIDTH, height: SOURCE_HEIGHT, data: sourceData }),
  )

  const result = await pngOf({
    width: SOURCE_WIDTH,
    height: FRAME_HEIGHT,
    data: modelData,
  })

  const output = await compositeMaskResult({
    sourceFile,
    result,
    masks: [{ png: await maskPng() }],
    featherPx: 0,
    isGuide: true,
    aspect: '16:9',
  })

  const raw = await sharp(output).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  await fs.rm(root, { recursive: true, force: true })

  return raw
}

describe('mask framing', () => {
  it('maps a full frame onto the source instead of into the area box', async () => {
    const { data, info } = await composite()
    // The right side of the area would be blue if the padded frame were
    // contained into the box. A full-frame mapping keeps it red.
    const index = (25 * info.width + 28) * info.channels

    expect(data[index]).toBeGreaterThan(150)
    expect(data[index + 2]).toBeLessThan(80)
  })
})

interface PixelsParams {
  width: number
  height: number
  shift?: number
}

function texture(params: PixelsParams): RgbaPixels {
  const { width, height, shift = 0 } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = (x + shift + width) % width
      const index = (y * width + x) * 4
      const value = (sourceX * 37 + y * 91) % 256

      data[index] = value
      data[index + 1] = (value * 3) % 256
      data[index + 2] = (value * 7) % 256
      data[index + 3] = 255
    }
  }

  return { data, width, height }
}

function areaMask(): Uint8Array {
  const width = 120
  const height = 90
  const mask = new Uint8Array(width * height)

  for (let y = 30; y < 60; y += 1) {
    for (let x = 50; x < 70; x += 1) {
      mask[y * width + x] = 255
    }
  }

  return mask
}

describe('mask alignment guard', () => {
  const width = 120
  const height = 90

  it('passes a mapping that lines up', () => {
    const source = texture({ width, height })
    const area = areaMask()
    const delta = ringDeltaE({ source, model: source, area, width, height })

    expect(delta).toBeLessThan(ALIGN_MAX_RING_DELTA_E)

    expect(() => {
      ensureAligned({ source, model: source, area, width, height })
    }).not.toThrow()
  })

  it('rejects a shifted mapping', () => {
    const source = texture({ width, height })
    const shifted = texture({ width, height, shift: 9 })
    const area = areaMask()

    expect(ringDeltaE({ source, model: shifted, area, width, height })).toBeGreaterThan(
      ALIGN_MAX_RING_DELTA_E,
    )

    expect(() => {
      ensureAligned({ source, model: shifted, area, width, height })
    }).toThrow(MaskAlignmentError)
  })
})
