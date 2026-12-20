import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'

export const GRAIN_WIDTH = 96
export const GRAIN_HEIGHT = 96
export const GRAIN_MASK = { x: 32, y: 24, width: 32, height: 48 }
export const GRAIN_FEATHER_PX = 8

export function fixtureModel(base: Buffer, model: RgbaPixels): RgbaPixels {
  return { data: Buffer.from(base), width: model.width, height: model.height }
}

export interface GrainFixture {
  root: string
  sourceFile: string
  modelFile: string
  maskFile: string
  pixels: RgbaPixels[]
}

const BACKGROUND = { r: 100, g: 112, b: 124 }
const OBJECT = { r: 200, g: 50, b: 40 }

function noiseSample(x: number, y: number): number {
  let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ 0x9e3779b9

  hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
  hash = hash ^ (hash >>> 16)

  return ((hash >>> 0) / 4294967295) * 2 - 1
}

function inMask(x: number, y: number): boolean {
  return (
    x >= GRAIN_MASK.x &&
    x < GRAIN_MASK.x + GRAIN_MASK.width &&
    y >= GRAIN_MASK.y &&
    y < GRAIN_MASK.y + GRAIN_MASK.height
  )
}

function writeColor(
  data: Buffer,
  offset: number,
  color: { r: number; g: number; b: number },
): void {
  data[offset] = color.r
  data[offset + 1] = color.g
  data[offset + 2] = color.b
  data[offset + 3] = 255
}

function noisyColor(x: number, y: number, hasNoise: boolean): { r: number; g: number; b: number } {
  const base = inMask(x, y) ? OBJECT : BACKGROUND

  if (!hasNoise) {
    return base
  }

  const noise = Math.round(24 * noiseSample(x, y))

  return { r: base.r + noise, g: base.g + noise, b: base.b + noise }
}

async function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: GRAIN_WIDTH, height: GRAIN_HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

export async function writeGrainFixture(isNoisy: boolean): Promise<GrainFixture> {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), `mask-grain-${isNoisy ? 'noisy' : 'clean'}-`),
  )

  const sourceData = Buffer.alloc(GRAIN_WIDTH * GRAIN_HEIGHT * 4)
  const modelData = Buffer.alloc(GRAIN_WIDTH * GRAIN_HEIGHT * 4)
  const maskData = Buffer.alloc(GRAIN_WIDTH * GRAIN_HEIGHT * 4)

  for (let y = 0; y < GRAIN_HEIGHT; y += 1) {
    for (let x = 0; x < GRAIN_WIDTH; x += 1) {
      const offset = (y * GRAIN_WIDTH + x) * 4

      writeColor(sourceData, offset, noisyColor(x, y, isNoisy))
      writeColor(modelData, offset, noisyColor(x, y, false))

      if (inMask(x, y)) {
        writeColor(maskData, offset, { r: 255, g: 255, b: 255 })
      }
    }
  }

  const sourceFile = path.join(root, 'source.png')
  const modelFile = path.join(root, 'model.png')
  const maskFile = path.join(root, 'mask.png')

  await fs.writeFile(sourceFile, await rawPng(sourceData))
  await fs.writeFile(modelFile, await rawPng(modelData))
  await fs.writeFile(maskFile, await rawPng(maskData))

  return {
    root,
    sourceFile,
    modelFile,
    maskFile,
    pixels: [await readRgba(sourceFile), await readRgba(modelFile)],
  }
}

export async function readGrainFixturePixels(fixture: GrainFixture): Promise<{
  source: RgbaPixels
  model: RgbaPixels
}> {
  return {
    source: await readRgba(fixture.sourceFile),
    model: await readRgba(fixture.modelFile),
  }
}
