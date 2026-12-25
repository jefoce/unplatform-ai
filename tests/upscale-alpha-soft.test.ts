import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import { upscaleImage } from '@/server/tools/upscale/engine'

import { resizeAlpha } from '../src/server/tools/upscale/preprocess.mjs'

const ROOT = path.join(os.tmpdir(), `upscale-soft-${process.pid}-${Date.now()}`)
const SIZE = 96
const RADIUS = 30
const EDGE = 6
const SUBJECT = { r: 190, g: 160, b: 140 }
const SCALE = 2

interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface SoftFixtureParams {
  width: number
  height: number
}

let source = ''

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function softFixture(params: SoftFixtureParams): Buffer {
  const { width, height } = params
  const data = Buffer.alloc(width * height * 4)
  const center = width / 2

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const distance = Math.hypot(x - center, y - center)
      const alpha = clamp((RADIUS - distance) / EDGE)
      const isInk = alpha > 0
      const offset = (y * width + x) * 4

      data[offset] = isInk ? SUBJECT.r : 0
      data[offset + 1] = isInk ? SUBJECT.g : 0
      data[offset + 2] = isInk ? SUBJECT.b : 0
      data[offset + 3] = Math.round(alpha * 255)
    }
  }

  return data
}

function alphaBox(params: { raw: Buffer; width: number; height: number; min: number }): Box | null {
  const { raw, width, height, min } = params
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = -1
  let maxY = -1
  let hasFound = false

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((raw[(y * width + x) * 4 + 3] ?? 0) < min) {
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

async function workerLikeTile(input: PixelBuffer, params: { scale: number }): Promise<PixelBuffer> {
  const width = input.width * 4
  const height = input.height * 4
  const outWidth = input.width * params.scale
  const outHeight = input.height * params.scale

  const rgb = new Uint8ClampedArray(input.width * input.height * 3)

  for (let pixel = 0; pixel < input.width * input.height; pixel += 1) {
    rgb[pixel * 3] = input.data[pixel * 4] ?? 0
    rgb[pixel * 3 + 1] = input.data[pixel * 4 + 1] ?? 0
    rgb[pixel * 3 + 2] = input.data[pixel * 4 + 2] ?? 0
  }

  const colorFour = await sharp(rgb, {
    raw: { width: input.width, height: input.height, channels: 3 },
  })
    .resize(width, height, { kernel: 'cubic' })
    .raw()
    .toBuffer()

  const color = await sharp(colorFour, {
    raw: { width, height, channels: 3 },
  })
    .resize(outWidth, outHeight, { kernel: 'cubic' })
    .raw()
    .toBuffer()

  const alpha = await resizeAlpha(input, width, height)

  const alphaOut = await sharp(alpha, {
    raw: { width, height, channels: 1 },
  })
    .resize(outWidth, outHeight, { kernel: 'cubic' })
    .toColourspace('b-w')
    .raw()
    .toBuffer()

  const out = new Uint8ClampedArray(outWidth * outHeight * 4)

  for (let pixel = 0; pixel < outWidth * outHeight; pixel += 1) {
    out[pixel * 4] = color[pixel * 3] ?? 0
    out[pixel * 4 + 1] = color[pixel * 3 + 1] ?? 0
    out[pixel * 4 + 2] = color[pixel * 3 + 2] ?? 0
    out[pixel * 4 + 3] = alphaOut[pixel] ?? 0
  }

  return { width: outWidth, height: outHeight, channels: 4, data: out }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  source = path.join(ROOT, 'soft.png')

  await sharp(softFixture({ width: SIZE, height: SIZE }), {
    raw: { width: SIZE, height: SIZE, channels: 4 },
  })
    .png()
    .toFile(source)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

interface EdgeErrorParams {
  raw: Uint8Array
  width: number
  height: number
}

interface EdgeError {
  samples: number
  mean: number
}

function edgeColorError(params: EdgeErrorParams): EdgeError {
  const { raw, width, height } = params
  let samples = 0
  let error = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const alpha = raw[offset + 3] ?? 0

      // The 1-4 px edge band sits inside the fade, not in the faintest fringe.
      if (alpha < 32 || alpha > 250) {
        continue
      }

      samples += 1

      error +=
        Math.abs((raw[offset] ?? 0) - SUBJECT.r) +
        Math.abs((raw[offset + 1] ?? 0) - SUBJECT.g) +
        Math.abs((raw[offset + 2] ?? 0) - SUBJECT.b)
    }
  }

  return { samples, mean: samples === 0 ? Infinity : error / samples / 3 }
}

describe('upscale soft alpha', () => {
  it('keeps the subject box and the edge color', async () => {
    const result = await upscaleImage({
      source,
      scale: SCALE,
      executor: { runTile: workerLikeTile },
      plan: null,
      tileSize: 32,
      format: 'png',
    })

    const decoded = await sharp(result.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const { width, height } = decoded.info
    const raw = decoded.data

    const sourceRaw = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

    const sourceAny = alphaBox({
      raw: sourceRaw.data,
      width: sourceRaw.info.width,
      height: sourceRaw.info.height,
      min: 1,
    })

    const outputAny = alphaBox({ raw, width, height, min: 1 })

    expect(sourceAny).not.toBeNull()
    expect(outputAny).not.toBeNull()

    if (sourceAny === null || outputAny === null) {
      return
    }

    expect(Math.abs(outputAny.minX - sourceAny.minX * SCALE)).toBeLessThanOrEqual(2)
    expect(Math.abs(outputAny.minY - sourceAny.minY * SCALE)).toBeLessThanOrEqual(2)
    expect(Math.abs(outputAny.maxX - (sourceAny.maxX * SCALE + 1))).toBeLessThanOrEqual(2)
    expect(Math.abs(outputAny.maxY - (sourceAny.maxY * SCALE + 1))).toBeLessThanOrEqual(2)

    const edge = edgeColorError({ raw, width, height })

    expect(edge.samples).toBeGreaterThan(0)
    expect(edge.mean).toBeLessThanOrEqual(6)
  }, 60_000)
})
