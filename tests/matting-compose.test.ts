import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  type MattingExecutor,
  type MattingMask,
  removeBackgroundImage,
} from '@/server/tools/matting/engine'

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
      return { width: side, height: side, epUsed: 'cpu' }
    },
    async runMask() {
      return mask
    },
  }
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
})
