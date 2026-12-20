import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { MaskMattingEdge } from '@/server/tools/mask/matting-edge'
import { type RgbaPixels } from '@/server/tools/mask/pixels'

const SIZE = 96

export const MASK = { x: 32, y: 24, width: 32, height: 48 }
export const OBJECT = { x: 32, y: 24, width: 26, height: 48 }
export const FEATHER_PX = 8
export const SCAN_Y = 48

interface Pixel {
  r: number
  g: number
  b: number
}

function isInside(rect: typeof MASK, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function baseColor(x: number, y: number): Pixel {
  return { r: 70 + Math.round(x * 0.4), g: 80 + Math.round(y * 0.4), b: 110 }
}

function modelColor(x: number, y: number): Pixel {
  if (isInside(OBJECT, x, y)) {
    return { r: 240, g: 60, b: 50 }
  }

  const base = baseColor(x, y)

  return {
    r: Math.round(base.r * 1.1) + 8,
    g: Math.round(base.g * 1.1) + 4,
    b: Math.round(base.b * 1.1) - 4,
  }
}

function layer(pixel: (x: number, y: number) => Pixel): Buffer {
  const data = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const color = pixel(x, y)
      const offset = (y * SIZE + x) * 4

      data[offset] = color.r
      data[offset + 1] = color.g
      data[offset + 2] = color.b
      data[offset + 3] = 255
    }
  }

  return data
}

async function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .png()
    .toBuffer()
}

export interface EdgeFixture {
  root: string
  sourceFile: string
  modelPng: Buffer
  maskPng: Buffer
}

/**
 * Base, model and mask with the object edge six pixels inside the feather band.
 */
export async function writeEdgeFixture(): Promise<EdgeFixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-matting-edge-'))
  const sourceFile = path.join(root, 'base.png')
  const modelPng = await rawPng(layer(modelColor))
  const maskData = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = MASK.y; y < MASK.y + MASK.height; y += 1) {
    for (let x = MASK.x; x < MASK.x + MASK.width; x += 1) {
      const offset = (y * SIZE + x) * 4

      maskData[offset] = 255
      maskData[offset + 1] = 255
      maskData[offset + 2] = 255
      maskData[offset + 3] = 255
    }
  }

  await fs.writeFile(sourceFile, await rawPng(layer(baseColor)))

  return { root, sourceFile, modelPng, maskPng: await rawPng(maskData) }
}

export const objectAlpha: MaskMattingEdge = async () => {
  const alpha = new Float32Array(SIZE * SIZE)

  for (let y = OBJECT.y; y < OBJECT.y + OBJECT.height; y += 1) {
    for (let x = OBJECT.x; x < OBJECT.x + OBJECT.width; x += 1) {
      alpha[y * SIZE + x] = 1
    }
  }

  return { alpha, modelId: 'birefnet-lite' }
}

export const failingEdge: MaskMattingEdge = async () => {
  throw new Error('matting worker failed')
}

export interface EdgeComposite {
  composite: Buffer
  report: MaskCompositeReport | null
}

interface CompositeParams {
  fixture: EdgeFixture
  mattingEdge?: MaskMattingEdge
}

export async function compositeEdge(params: CompositeParams): Promise<EdgeComposite> {
  const { fixture, mattingEdge } = params
  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: FEATHER_PX,
    isGuide: false,
    mattingEdge,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  return { composite: await sharp(png).ensureAlpha().raw().toBuffer(), report }
}

interface PixelParams extends RgbaPixels {
  x: number
  y: number
}

export function pixelAt(params: PixelParams): [number, number, number] {
  const { data, x, y } = params
  const offset = (y * SIZE + x) * 4

  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0]
}

function deltaEAt(base: RgbaPixels, composite: Buffer, x: number, y: number): number {
  const [r, g, b] = pixelAt({ ...base, x, y })
  const offset = (y * SIZE + x) * 4

  return deltaE76(
    rgbToLab([r, g, b]),
    rgbToLab([composite[offset] ?? 0, composite[offset + 1] ?? 0, composite[offset + 2] ?? 0]),
  )
}

export function maxAdjacent(params: {
  data: Buffer
  y: number
  fromX: number
  toX: number
}): number {
  const { data, y, fromX, toX } = params
  let max = 0

  for (let x = fromX; x < toX; x += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const here = data[(y * SIZE + x) * 4 + channel] ?? 0
      const next = data[(y * SIZE + x + 1) * 4 + channel] ?? 0

      max = Math.max(max, Math.abs(next - here))
    }
  }

  return max
}

export function edgeBandSum(params: { base: RgbaPixels; composite: Buffer }): {
  sum: number
  count: number
} {
  const { base, composite } = params
  let sum = 0
  let count = 0

  for (let y = MASK.y; y < MASK.y + MASK.height; y += 1) {
    for (let x = OBJECT.x + OBJECT.width; x < MASK.x + MASK.width; x += 1) {
      sum += deltaEAt(base, composite, x, y)
      count += 1
    }
  }

  return { sum, count }
}
