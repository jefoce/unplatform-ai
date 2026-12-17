import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { Tensor } from 'onnxruntime-node'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cropMap, scaleRect } from '@/server/tools/blur-background/content.mjs'
import { focusBandPixels } from '@/server/tools/blur-background/engine'
import { upsampleDepth } from '@/server/tools/blur-background/upsample.mjs'

import { handle } from '../src/server/tools/blur-background/preprocess.mjs'

const ROOT = path.join(os.tmpdir(), `blur-depth-content-${process.pid}-${randomUUID()}`)
const SIZE = 518
const MULTIPLE_OF = 14

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

function sourceRect(width: number, height: number): Rect {
  const side = Math.min(width, height) / 2
  const left = Math.round((width - side) / 2)
  const top = Math.round((height - side) / 2)

  return { left, top, width: side, height: side }
}

async function writeSource(width: number, height: number, rect: Rect): Promise<string> {
  const data = Buffer.alloc(width * height * 3)
  const file = path.join(ROOT, `source-${width}x${height}.png`)

  for (let y = rect.top; y < rect.top + rect.height; y += 1) {
    for (let x = rect.left; x < rect.left + rect.width; x += 1) {
      const offset = (y * width + x) * 3

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
    }
  }

  await sharp(data, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(file)

  return file
}

async function objectBox(png: Buffer): Promise<Rect> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const value = data[(y * info.width + x) * info.channels] ?? 0

      if (value <= 128) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x + 1)
      bottom = Math.max(bottom, y + 1)
    }
  }

  return { left, top, width: right - left, height: bottom - top }
}

function fakeCore(isDynamic: boolean) {
  const session = {
    inputNames: ['pixel_values'],
    inputMetadata: [
      {
        isTensor: true,
        type: 'float32',
        shape: isDynamic ? [1, 1, 3, 'height', 'width'] : [1, 1, 3, SIZE, SIZE],
      },
    ],
    run: async (feeds: Record<string, Tensor>) => {
      const input = feeds.pixel_values

      if (input === undefined) {
        throw new Error('No pixel_values feed')
      }

      const dims = input.dims
      const height = dims.at(-2) ?? 0
      const width = dims.at(-1) ?? 0
      const plane = height * width
      const data = input.data as Float32Array
      const depth = new Float32Array(plane)

      for (let index = 0; index < plane; index += 1) {
        depth[index] =
          0.299 * (data[index] ?? 0) +
          0.587 * (data[plane + index] ?? 0) +
          0.114 * (data[2 * plane + index] ?? 0)
      }

      return { predicted_depth: new Tensor('float32', depth, [1, height, width]) }
    },
  }

  return {
    run: async (params: { execute: (sessions: unknown[]) => Promise<unknown> }) => {
      const value = await params.execute([{ session }])

      return { value, epUsed: 'cpu' }
    },
    armIdle: () => {},
  } as unknown as Parameters<typeof handle>[0]
}

async function runDepth(sourcePath: string, width: number, height: number, isDynamic: boolean) {
  const reply = await handle(fakeCore(isDynamic), {
    type: 'depth-image',
    id: 1,
    modelPath: '/models/depth/model.onnx',
    sourcePath,
    maxImagePixels: 50_000_000,
    size: SIZE,
    multipleOf: MULTIPLE_OF,
    resample: 1,
    mean: [0, 0, 0],
    std: [1, 1, 1],
    depthMode: 'inverse',
    isNearDark: false,
    width,
    height,
  })

  const result = reply.result as { data: ArrayBuffer }

  return Buffer.from(result.data)
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('content crop helper', () => {
  it('copies the content rectangle out of an odd-sized map', () => {
    const map = {
      data: Float32Array.from({ length: 35 }, (_, index) => {
        return index
      }),
      width: 7,
      height: 5,
    }

    const cropped = cropMap(map, { left: 1, top: 2, width: 4, height: 2 })

    expect(cropped.width).toBe(4)
    expect(cropped.height).toBe(2)
    expect(Array.from(cropped.data)).toEqual([15, 16, 17, 18, 22, 23, 24, 25])
  })

  it('scales a rectangle between spaces', () => {
    expect(scaleRect({ left: 1, top: 2, width: 4, height: 2 }, 7, 5, 14, 10)).toEqual({
      left: 2,
      top: 4,
      width: 8,
      height: 4,
    })
  })
})

describe('depth content alignment', () => {
  it.each([
    { label: 'fixed', width: 1600, height: 600, isDynamic: false },
    { label: 'fixed', width: 600, height: 1600, isDynamic: false },
    { label: 'dynamic', width: 1600, height: 600, isDynamic: true },
    { label: 'dynamic', width: 600, height: 1600, isDynamic: true },
  ])('keeps the bright box in place for $label $width x $height', async (item) => {
    const rect = sourceRect(item.width, item.height)
    const file = await writeSource(item.width, item.height, rect)
    const png = await runDepth(file, item.width, item.height, item.isDynamic)
    const box = await objectBox(png)

    expect(Math.abs(box.left - rect.left)).toBeLessThanOrEqual(2)
    expect(Math.abs(box.top - rect.top)).toBeLessThanOrEqual(2)
    expect(Math.abs(box.left + box.width - (rect.left + rect.width))).toBeLessThanOrEqual(2)
    expect(Math.abs(box.top + box.height - (rect.top + rect.height))).toBeLessThanOrEqual(2)
  })
})

describe('blur focus band', () => {
  it('lands on the object in a wide depth map', () => {
    const width = 1600
    const height = 600
    const data = new Float32Array(width * height).fill(0.1)
    const rect = { left: 600, top: 150, width: 400, height: 300 }

    for (let y = rect.top; y < rect.top + rect.height; y += 1) {
      for (let x = rect.left; x < rect.left + rect.width; x += 1) {
        data[y * width + x] = 1
      }
    }

    const band = focusBandPixels({ depth: { data, width, height }, width, height, focus: 1 })
    let sumX = 0
    let sumY = 0
    let count = 0

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if ((band[(y * width + x) * 4 + 3] ?? 0) > 0) {
          sumX += x
          sumY += y
          count += 1
        }
      }
    }

    expect(count).toBeGreaterThan(0)
    expect(Math.abs(sumX / count - 800)).toBeLessThanOrEqual(2)
    expect(Math.abs(sumY / count - 300)).toBeLessThanOrEqual(2)
  })
})

describe('edge aware upsample', () => {
  it('keeps a one pixel transition where the guide edge sits', () => {
    const depth = { data: Float32Array.from([0, 0, 1, 1]), width: 4, height: 1 }
    const guide = Uint8Array.from([0, 0, 0, 0, 255, 255, 255, 255])
    const out = upsampleDepth({ depth, guide, outWidth: 8, outHeight: 1 })

    expect(out[3] ?? 1).toBeLessThan(0.2)
    expect(out[4] ?? 0).toBeGreaterThan(0.8)
  })
})
