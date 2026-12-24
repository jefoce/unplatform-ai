import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import type { CleanUpExecutor } from '@/server/tools/clean-up/engine'
import { readMaskRaw, readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'

export const RING_SIZE = 96
export const RING_MASK = { x: 32, y: 24, width: 32, height: 48 }
export const RING_FEATHER_PX = 4
const HALO_RING = 5
const HALO_VALUE = 200

const BASE = { r: 30, g: 42, b: 54 }

export type RingFixtureKind = 'clear' | 'visible'

export interface RingRepairFixture {
  root: string
  sourceFile: string
  modelFile: string
  maskFile: string
  modelPng: Buffer
  maskPng: Buffer
}

function inMask(x: number, y: number): boolean {
  return (
    x >= RING_MASK.x &&
    x < RING_MASK.x + RING_MASK.width &&
    y >= RING_MASK.y &&
    y < RING_MASK.y + RING_MASK.height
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

function imageData(kind: RingFixtureKind): Buffer {
  const data = Buffer.alloc(RING_SIZE * RING_SIZE * 4)

  for (let y = 0; y < RING_SIZE; y += 1) {
    for (let x = 0; x < RING_SIZE; x += 1) {
      const offset = (y * RING_SIZE + x) * 4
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
  const data = Buffer.alloc(RING_SIZE * RING_SIZE * 4)

  for (let y = 0; y < RING_SIZE; y += 1) {
    for (let x = 0; x < RING_SIZE; x += 1) {
      const offset = (y * RING_SIZE + x) * 4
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
  return sharp(data, { raw: { width: RING_SIZE, height: RING_SIZE, channels: 4 } })
    .png()
    .toBuffer()
}

export async function writeRingRepairFixture(kind: RingFixtureKind): Promise<RingRepairFixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `mask-ring-repair-${kind}-`))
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

export async function readRingFixture(fixture: RingRepairFixture): Promise<{
  source: RgbaPixels
  mask: Uint8Array
}> {
  return {
    source: await readRgba(fixture.sourceFile),
    mask: await readMaskRaw({ png: fixture.maskPng, width: RING_SIZE, height: RING_SIZE }),
  }
}

/**
 * Fills painted pixels with the flat source colour, standing in for an
 * inpainting engine in unit tests.
 */
export const flatRingExecutor: CleanUpExecutor = {
  async run(input): Promise<PixelBuffer> {
    const { image, mask } = input
    const data = new Uint8ClampedArray(image.data)

    for (const [index, value] of mask.entries()) {
      if ((value ?? 0) === 0) {
        continue
      }

      data[index * 3] = BASE.r
      data[index * 3 + 1] = BASE.g
      data[index * 3 + 2] = BASE.b
    }

    return { width: image.width, height: image.height, channels: image.channels, data }
  },
}
