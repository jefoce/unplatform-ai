import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { clamp } from 'lodash-es'
import sharp from 'sharp'

import type { MaskDepthMap } from '@/server/tools/mask/depth-guard'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

export const DOF_WIDTH = 480
export const DOF_HEIGHT = 400
const DOF_MASK = { left: 60, top: 48, width: 360, height: 300 } as const
const DOF_SOFT_EDGE_X = 300
const DOF_DEPTH_SPLIT_X = 100

export const DOF_SOFT_POINT = { x: 90, y: 200 } as const
export const DOF_SHARP_POINT = { x: 360, y: 200 } as const
export const DOF_CROSS_POINT = { x: 102, y: 200 } as const
export const DOF_SOFT_RECT = { left: 72, top: 72, width: 208, height: 256 } as const

export interface DofPixels {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  depth: MaskDepthMap
}

export interface DofFixtureFiles {
  root: string
  sourceFile: string
  resultPng: Buffer
  maskPng: Buffer
  pixels: DofPixels
}

interface TextureParams {
  x: number
  y: number
  seed: number
}

interface PointParams {
  x: number
  y: number
}

interface EnergyParams {
  pixels: RgbaPixels
  left: number
  top: number
  width: number
  height: number
}

function textureChannel(params: TextureParams): number {
  const { x, y, seed } = params
  const mixed = Math.imul(x + seed * 17, 374761393) + Math.imul(y + seed * 29, 668265263)

  return 35 + (((mixed >>> 7) & 0x7fffffff) % 185)
}

function modelPixel(params: PointParams): [number, number, number] {
  const { x, y } = params

  return [
    textureChannel({ x, y, seed: 1 }),
    textureChannel({ x, y, seed: 2 }),
    textureChannel({ x, y, seed: 3 }),
  ]
}

function softPixel(params: PointParams): [number, number, number] {
  const { x, y } = params
  const sum: [number, number, number] = [0, 0, 0]

  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const sx = clamp(x + dx, 0, DOF_WIDTH - 1)
      const sy = clamp(y + dy, 0, DOF_HEIGHT - 1)
      const pixel = modelPixel({ x: sx, y: sy })

      sum[0] += pixel[0]
      sum[1] += pixel[1]
      sum[2] += pixel[2]
    }
  }

  return [Math.round(sum[0] / 25), Math.round(sum[1] / 25), Math.round(sum[2] / 25)]
}

function writePixel(params: WriteParams): void {
  const { data, x, y, color, alpha } = params
  const offset = (y * DOF_WIDTH + x) * 4

  data[offset] = color[0]
  data[offset + 1] = color[1]
  data[offset + 2] = color[2]
  data[offset + 3] = alpha
}

interface WriteParams {
  data: Buffer
  x: number
  y: number
  color: readonly [number, number, number]
  alpha: number
}

interface WriteDofPixelParams {
  modelData: Buffer
  sourceData: Buffer
  alpha: Uint8Array
  depthData: Float32Array
  x: number
  y: number
  isInside: boolean
}

function writeDofPixel(params: WriteDofPixelParams): void {
  const { modelData, sourceData, alpha, depthData, x, y, isInside } = params
  const index = y * DOF_WIDTH + x
  const model = modelPixel({ x, y })
  const source = x < DOF_SOFT_EDGE_X ? softPixel({ x, y }) : model

  writePixel({ data: modelData, x, y, color: model, alpha: 255 })
  writePixel({ data: sourceData, x, y, color: source, alpha: 255 })
  alpha[index] = isInside ? 255 : 0
  depthData[index] = x < DOF_DEPTH_SPLIT_X ? 0.1 : 0.9
}

export function buildDofPixels(): DofPixels {
  const modelData = Buffer.alloc(DOF_WIDTH * DOF_HEIGHT * 4)
  const sourceData = Buffer.alloc(DOF_WIDTH * DOF_HEIGHT * 4)
  const alpha = new Uint8Array(DOF_WIDTH * DOF_HEIGHT)
  const depthData = new Float32Array(DOF_WIDTH * DOF_HEIGHT)
  const right = DOF_MASK.left + DOF_MASK.width
  const bottom = DOF_MASK.top + DOF_MASK.height

  for (let y = 0; y < DOF_HEIGHT; y += 1) {
    for (let x = 0; x < DOF_WIDTH; x += 1) {
      const isInside = x >= DOF_MASK.left && x < right && y >= DOF_MASK.top && y < bottom

      writeDofPixel({ modelData, sourceData, alpha, depthData, x, y, isInside })
    }
  }

  return {
    source: { data: sourceData, width: DOF_WIDTH, height: DOF_HEIGHT },
    model: { data: modelData, width: DOF_WIDTH, height: DOF_HEIGHT },
    alpha,
    depth: { data: depthData, width: DOF_WIDTH, height: DOF_HEIGHT },
  }
}

export function uniformDepth(): MaskDepthMap {
  return {
    data: new Float32Array(DOF_WIDTH * DOF_HEIGHT).fill(0.5),
    width: DOF_WIDTH,
    height: DOF_HEIGHT,
  }
}

interface LumaParams {
  pixels: RgbaPixels
  x: number
  y: number
}

function lumaAt(params: LumaParams): number {
  const { pixels, x, y } = params
  const offset = (y * pixels.width + x) * 4

  return (
    (pixels.data[offset] ?? 0) * 0.2126 +
    (pixels.data[offset + 1] ?? 0) * 0.7152 +
    (pixels.data[offset + 2] ?? 0) * 0.0722
  )
}

export function laplacianEnergy(params: EnergyParams): number {
  const { pixels, left, top, width, height } = params
  let sum = 0
  let count = 0

  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      const center = lumaAt({ pixels, x, y })

      const value =
        4 * center -
        lumaAt({ pixels, x: x - 1, y }) -
        lumaAt({ pixels, x: x + 1, y }) -
        lumaAt({ pixels, x, y: y - 1 }) -
        lumaAt({ pixels, x, y: y + 1 })

      sum += value * value
      count += 1
    }
  }

  if (count === 0) {
    return 0
  }

  return sum / count
}

function rgbaPng(pixels: RgbaPixels): Promise<Buffer> {
  return sharp(pixels.data, {
    raw: { width: pixels.width, height: pixels.height, channels: 4 },
  })
    .png()
    .toBuffer()
}

export async function writeDofFixture(): Promise<DofFixtureFiles> {
  const pixels = buildDofPixels()
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-dof-'))
  const sourceFile = path.join(root, 'source.png')

  const [sourcePng, resultPng, maskPng] = await Promise.all([
    rgbaPng(pixels.source),
    rgbaPng(pixels.model),
    sharp(Buffer.from(pixels.alpha), {
      raw: { width: DOF_WIDTH, height: DOF_HEIGHT, channels: 1 },
    })
      .png()
      .toBuffer(),
  ])

  await fs.writeFile(sourceFile, sourcePng)

  return { root, sourceFile, resultPng, maskPng, pixels }
}
