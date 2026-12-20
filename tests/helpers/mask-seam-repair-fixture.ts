import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { CleanUpExecutor } from '@/server/tools/clean-up/engine'
import { readMaskRaw, readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'

export const SEAM_SIZE = 96
export const SEAM_MASK = { x: 32, y: 24, width: 32, height: 48 }
export const SEAM_FEATHER_PX = 4
const HALO_RING = 3
const HALO_VALUE = 140

const BASE = { r: 100, g: 112, b: 124 }

export type SeamFixtureKind = 'clear' | 'visible'

export interface SeamRepairFixture {
  root: string
  sourceFile: string
  modelFile: string
  maskFile: string
  modelPng: Buffer
  maskPng: Buffer
}

function inMask(x: number, y: number): boolean {
  return (
    x >= SEAM_MASK.x &&
    x < SEAM_MASK.x + SEAM_MASK.width &&
    y >= SEAM_MASK.y &&
    y < SEAM_MASK.y + SEAM_MASK.height
  )
}

function isHaloPixel(x: number, y: number): boolean {
  for (let dy = -HALO_RING; dy <= HALO_RING; dy += 1) {
    for (let dx = -HALO_RING; dx <= HALO_RING; dx += 1) {
      if (!inMask(x + dx, y + dy)) {
        return true
      }
    }
  }

  return false
}

function imageData(kind: SeamFixtureKind): Buffer {
  const data = Buffer.alloc(SEAM_SIZE * SEAM_SIZE * 4)

  for (let y = 0; y < SEAM_SIZE; y += 1) {
    for (let x = 0; x < SEAM_SIZE; x += 1) {
      const offset = (y * SEAM_SIZE + x) * 4
      const add = kind === 'visible' && inMask(x, y) && isHaloPixel(x, y) ? HALO_VALUE : 0

      data[offset] = Math.min(255, BASE.r + add)
      data[offset + 1] = Math.min(255, BASE.g + add)
      data[offset + 2] = Math.min(255, BASE.b + add)
      data[offset + 3] = 255
    }
  }

  return data
}

function maskData(): Buffer {
  const data = Buffer.alloc(SEAM_SIZE * SEAM_SIZE * 4)

  for (let y = 0; y < SEAM_SIZE; y += 1) {
    for (let x = 0; x < SEAM_SIZE; x += 1) {
      const offset = (y * SEAM_SIZE + x) * 4
      const value = inMask(x, y) ? 255 : 0

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return data
}

function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: SEAM_SIZE, height: SEAM_SIZE, channels: 4 } })
    .png()
    .toBuffer()
}

export async function writeSeamRepairFixture(kind: SeamFixtureKind): Promise<SeamRepairFixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `mask-seam-repair-${kind}-`))
  const sourceFile = path.join(root, 'source.png')
  const modelFile = path.join(root, 'model.png')
  const maskFile = path.join(root, 'mask.png')
  const sourcePng = await rawPng(imageData('clear'))
  const modelPng = await rawPng(imageData(kind))
  const maskPng = await rawPng(maskData())

  await fs.writeFile(sourceFile, sourcePng)
  await fs.writeFile(modelFile, modelPng)
  await fs.writeFile(maskFile, maskPng)

  return { root, sourceFile, modelFile, maskFile, modelPng, maskPng }
}

export async function readSeamFixture(fixture: SeamRepairFixture): Promise<{
  source: RgbaPixels
  mask: Uint8Array
}> {
  return {
    source: await readRgba(fixture.sourceFile),
    mask: await readMaskRaw({ png: fixture.maskPng, width: SEAM_SIZE, height: SEAM_SIZE }),
  }
}

interface FillRowParams {
  data: Uint8ClampedArray
  mask: Uint8Array
  width: number
  y: number
}

function findUnmasked(params: {
  mask: Uint8Array
  width: number
  y: number
  from: number
  step: number
}): number {
  const { mask, width, y, from, step } = params

  for (let column = from; column >= 0 && column < width; column += step) {
    if ((mask[y * width + column] ?? 0) === 0) {
      return y * width + column
    }
  }

  return -1
}

interface AverageChannelParams {
  data: Uint8ClampedArray
  leftIndex: number
  rightIndex: number
  channel: number
}

function averageChannel(params: AverageChannelParams): number {
  const { data, leftIndex, rightIndex, channel } = params
  let sum = 0
  let count = 0

  if (leftIndex >= 0) {
    sum += data[leftIndex * 3 + channel] ?? 0
    count += 1
  }

  if (rightIndex >= 0) {
    sum += data[rightIndex * 3 + channel] ?? 0
    count += 1
  }

  if (count === 0) {
    return 0
  }

  return Math.round(sum / count)
}

function fillMaskedRow(params: FillRowParams): void {
  const { data, mask, width, y } = params

  for (let x = 0; x < width; x += 1) {
    const index = y * width + x

    if ((mask[index] ?? 0) === 0) {
      continue
    }

    const leftIndex = findUnmasked({ mask, width, y, from: x - 1, step: -1 })
    const rightIndex = findUnmasked({ mask, width, y, from: x + 1, step: 1 })

    for (let channel = 0; channel < 3; channel += 1) {
      const value = averageChannel({ data, leftIndex, rightIndex, channel })

      data[index * 3 + channel] = value
    }
  }
}

/**
 * Fills painted pixels from the nearest unpainted pixels on the same row,
 * standing in for an inpainting engine in unit tests.
 */
export const contextFillExecutor: CleanUpExecutor = {
  async run(input): Promise<PixelBuffer> {
    const { image, mask } = input
    const data = new Uint8ClampedArray(image.data)

    for (let y = 0; y < image.height; y += 1) {
      fillMaskedRow({ data, mask, width: image.width, y })
    }

    return { width: image.width, height: image.height, channels: image.channels, data }
  },
}
