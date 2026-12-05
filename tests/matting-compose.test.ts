import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { removeBackgroundImage } from '@/server/tools/matting/engine'
import type { MattingExecutor, MattingMask } from '@/server/tools/matting/types'

const ROOT = path.join(os.tmpdir(), `matting-compose-${process.pid}-${Date.now()}`)
const FIXTURES = path.join(process.cwd(), 'tests', 'fixtures', 'matting')
const IMAGE_SIDE = 160
const TIERS = [320, 1024] as const

let source: string

async function storedMask(side: number): Promise<MattingMask> {
  const raw = await sharp(path.join(FIXTURES, `subject-${side}.png`))
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })

  return {
    width: raw.info.width,
    height: raw.info.height,
    data: Float32Array.from(raw.data, (value) => {
      return value / 255
    }),
  }
}

function fixtureExecutor(params: { side: number; mask: MattingMask }): MattingExecutor {
  const { side, mask } = params

  return {
    async modelInfo() {
      return { width: side, height: side, epUsed: 'cpu', fit: 'stretch', kernel: 'lanczos3' }
    },
    async runMask() {
      return mask
    },
    async runMaskBatch() {
      return [mask]
    },
  }
}

interface AlphaBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

function alphaFraction(params: { data: Buffer; width: number; box: AlphaBox }): number {
  const { data, width, box } = params
  const left = Math.floor(box.x0 * width)
  const right = Math.ceil(box.x1 * width)
  const top = Math.floor(box.y0 * width)
  const bottom = Math.ceil(box.y1 * width)
  let opaque = 0
  let total = 0

  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      if (alphaAt({ data, width, x, y }) > 127) {
        opaque += 1
      }

      total += 1
    }
  }

  return opaque / total
}

function alphaAt(params: { data: Buffer; width: number; x: number; y: number }): number {
  const { data, width, x, y } = params

  return data[(y * width + x) * 4 + 3] ?? -1
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  source = path.join(ROOT, 'source.png')

  await sharp({
    create: {
      width: IMAGE_SIDE,
      height: IMAGE_SIDE,
      channels: 3,
      background: { r: 40, g: 120, b: 200 },
    },
  })
    .png()
    .toFile(source)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('matting composition', () => {
  it.each(TIERS)('keeps the subject opaque for the %i px tier', async (side) => {
    const result = await removeBackgroundImage({
      source,
      edge: 'soft',
      executor: fixtureExecutor({ side, mask: await storedMask(side) }),
    })

    const decoded = await sharp(result.data).raw().toBuffer({ resolveWithObject: true })

    expect(decoded.info.width).toBe(IMAGE_SIDE)
    expect(decoded.info.height).toBe(IMAGE_SIDE)
    expect(decoded.info.channels).toBe(4)

    const centerFrom = Math.round(IMAGE_SIDE * 0.45)
    const centerTo = Math.round(IMAGE_SIDE * 0.55)

    for (let y = centerFrom; y < centerTo; y += 1) {
      for (let x = centerFrom; x < centerTo; x += 1) {
        expect(alphaAt({ data: decoded.data, width: IMAGE_SIDE, x, y })).toBe(255)
      }
    }

    expect(alphaAt({ data: decoded.data, width: IMAGE_SIDE, x: 0, y: 0 })).toBe(0)
    expect(alphaAt({ data: decoded.data, width: IMAGE_SIDE, x: IMAGE_SIDE - 1, y: 0 })).toBe(0)
  })

  it.each(TIERS)(
    'keeps the subject box above 50 percent with corners under 5 for %i px',
    async (side) => {
      const result = await removeBackgroundImage({
        source,
        edge: 'soft',
        executor: fixtureExecutor({ side, mask: await storedMask(side) }),
      })

      const decoded = await sharp(result.data).raw().toBuffer({ resolveWithObject: true })

      const subject = alphaFraction({
        data: decoded.data,
        width: IMAGE_SIDE,
        box: { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7 },
      })

      const corners = [
        { x0: 0, y0: 0, x1: 0.15, y1: 0.15 },
        { x0: 0.85, y0: 0, x1: 1, y1: 0.15 },
        { x0: 0, y0: 0.85, x1: 0.15, y1: 1 },
        { x0: 0.85, y0: 0.85, x1: 1, y1: 1 },
      ].map((box) => {
        return alphaFraction({ data: decoded.data, width: IMAGE_SIDE, box })
      })

      expect(subject).toBeGreaterThan(0.5)

      for (const corner of corners) {
        expect(corner).toBeLessThan(0.05)
      }
    },
  )
})
