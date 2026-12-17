import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { planTiles } from '@/core/tools/tiling/tile-plan'
import { upscaleImage } from '@/server/tools/upscale/engine'
import { mockExecutor } from '@/server/tools/upscale/mock'

const ROOT = path.join(os.tmpdir(), `upscale-alpha-${process.pid}-${Date.now()}`)
const SIZE = 40
const INSET = 8
const RED = { r: 255, g: 0, b: 0 }
const HIDDEN = { r: 0, g: 255, b: 0 }

interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface BBoxParams {
  width: number
  height: number
  isInk: (offset: number) => boolean
}

let source = ''

function transparentFixture(): Buffer {
  const data = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const isInside = x >= INSET && x < SIZE - INSET && y >= INSET && y < SIZE - INSET
      const color = isInside ? RED : HIDDEN
      const offset = (y * SIZE + x) * 4

      data[offset] = color.r
      data[offset + 1] = color.g
      data[offset + 2] = color.b
      data[offset + 3] = isInside ? 255 : 0
    }
  }

  return data
}

function bbox(params: BBoxParams): Box | null {
  const { width, height, isInk } = params
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = -1
  let maxY = -1
  let hasFound = false

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isInk((y * width + x) * 4)) {
        continue
      }

      hasFound = true
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (!hasFound) {
    return null
  }

  return { minX, minY, maxX, maxY }
}

function expectEdge(received: Box | null, expected: Box, tolerance: number): void {
  expect(received).not.toBeNull()

  if (received === null) {
    return
  }

  expect(Math.abs(received.minX - expected.minX)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(received.minY - expected.minY)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(received.maxX - expected.maxX)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(received.maxY - expected.maxY)).toBeLessThanOrEqual(tolerance)
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  source = path.join(ROOT, 'transparent.png')

  await sharp(transparentFixture(), {
    raw: { width: SIZE, height: SIZE, channels: 4 },
  })
    .png()
    .toFile(source)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('upscale transparent image', () => {
  it('keeps alpha and color edges together at 2x and 4x', async () => {
    for (const scale of [2, 4] as const) {
      const result = await upscaleImage({
        source,
        scale,
        executor: mockExecutor,
        plan: planTiles({ width: SIZE, height: SIZE, scale, tileSize: 16, overlap: 8 }),
        format: 'png',
      })

      expect(result.width).toBe(SIZE * scale)
      expect(result.height).toBe(SIZE * scale)

      const decoded = await sharp(result.data)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })

      const { width, height } = decoded.info
      const raw = decoded.data

      const anyAlpha = bbox({
        width,
        height,
        isInk: (offset) => {
          return (raw[offset + 3] ?? 0) > 0
        },
      })

      const solidAlpha = bbox({
        width,
        height,
        isInk: (offset) => {
          return (raw[offset + 3] ?? 0) >= 128
        },
      })

      const colorBox = bbox({
        width,
        height,
        isInk: (offset) => {
          return (raw[offset] ?? 0) + (raw[offset + 1] ?? 0) + (raw[offset + 2] ?? 0) > 0
        },
      })

      expectEdge(
        solidAlpha,
        {
          minX: INSET * scale,
          minY: INSET * scale,
          maxX: (SIZE - INSET) * scale - 1,
          maxY: (SIZE - INSET) * scale - 1,
        },
        1,
      )

      expect(colorBox).toEqual(anyAlpha)

      let hiddenInk = 0

      for (let offset = 0; offset < raw.length; offset += 4) {
        if ((raw[offset + 3] ?? 0) !== 0) {
          continue
        }

        hiddenInk += (raw[offset] ?? 0) + (raw[offset + 1] ?? 0) + (raw[offset + 2] ?? 0)
      }

      expect(hiddenInk).toBe(0)
    }
  })
})
