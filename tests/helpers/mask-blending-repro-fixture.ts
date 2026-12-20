import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'

export const REPRO_SIZE = 512
export const REPRO_FEATHER_PX = 3
const REPRO_MASK = { x: 106, y: 48, width: 300, height: 416 }

export const REPRO_SHIFT = { x: 96, y: 40, width: 320, height: 448 }
export const REPRO_OBJECT = { x: 160, y: 140, width: 160, height: 200 }
const SHIFT = [9, 5, -8] as const
const OBJECT_COLOUR = [232, 236, 240] as const

export type ReproKind = 'sky' | 'subject'

export interface ReproFixture {
  root: string
  sourceFile: string
  modelFile: string
  maskFile: string
  modelPng: Buffer
  maskPng: Buffer
  objectAlpha: Float32Array
}

function skyPixel(y: number): [number, number, number] {
  return [
    Math.round(30 + (80 * y) / REPRO_SIZE),
    Math.round(95 + (90 * y) / REPRO_SIZE),
    Math.round(185 - (60 * y) / REPRO_SIZE),
  ]
}

function inRect(
  rect: { x: number; y: number; width: number; height: number },
  x: number,
  y: number,
): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function modelPixel(kind: ReproKind, x: number, y: number): [number, number, number] {
  const base = skyPixel(y)

  if (kind === 'subject' && inRect(REPRO_OBJECT, x, y)) {
    return [...OBJECT_COLOUR]
  }

  if (!inRect(REPRO_SHIFT, x, y)) {
    return base
  }

  return [base[0] + SHIFT[0], base[1] + SHIFT[1], base[2] + SHIFT[2]]
}

function modelData(kind: ReproKind): Buffer {
  const data = Buffer.alloc(REPRO_SIZE * REPRO_SIZE * 4)

  for (let y = 0; y < REPRO_SIZE; y += 1) {
    for (let x = 0; x < REPRO_SIZE; x += 1) {
      const offset = (y * REPRO_SIZE + x) * 4
      const pixel = modelPixel(kind, x, y)

      data[offset] = pixel[0]
      data[offset + 1] = pixel[1]
      data[offset + 2] = pixel[2]
      data[offset + 3] = 255
    }
  }

  return data
}

function sourceData(): Buffer {
  const data = Buffer.alloc(REPRO_SIZE * REPRO_SIZE * 4)

  for (let y = 0; y < REPRO_SIZE; y += 1) {
    const base = skyPixel(y)

    for (let x = 0; x < REPRO_SIZE; x += 1) {
      const offset = (y * REPRO_SIZE + x) * 4

      data[offset] = base[0]
      data[offset + 1] = base[1]
      data[offset + 2] = base[2]
      data[offset + 3] = 255
    }
  }

  return data
}

function maskData(): Buffer {
  const data = Buffer.alloc(REPRO_SIZE * REPRO_SIZE * 4)

  for (let y = 0; y < REPRO_SIZE; y += 1) {
    for (let x = 0; x < REPRO_SIZE; x += 1) {
      const offset = (y * REPRO_SIZE + x) * 4
      const value = inRect(REPRO_MASK, x, y) ? 255 : 0

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return data
}

function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: REPRO_SIZE, height: REPRO_SIZE, channels: 4 } })
    .png()
    .toBuffer()
}

function objectAlpha(): Float32Array {
  const alpha = new Float32Array(REPRO_SIZE * REPRO_SIZE)

  for (let y = REPRO_OBJECT.y; y < REPRO_OBJECT.y + REPRO_OBJECT.height; y += 1) {
    for (let x = REPRO_OBJECT.x; x < REPRO_OBJECT.x + REPRO_OBJECT.width; x += 1) {
      alpha[y * REPRO_SIZE + x] = 1
    }
  }

  return alpha
}

export async function writeReproFixture(kind: ReproKind): Promise<ReproFixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `mask-repro-${kind}-`))
  const sourceFile = path.join(root, 'source.png')
  const modelFile = path.join(root, 'model.png')
  const maskFile = path.join(root, 'mask.png')
  const sourcePng = await rawPng(sourceData())
  const modelPng = await rawPng(modelData(kind))
  const maskPng = await rawPng(maskData())

  await fs.writeFile(sourceFile, sourcePng)
  await fs.writeFile(modelFile, modelPng)
  await fs.writeFile(maskFile, maskPng)

  return {
    root,
    sourceFile,
    modelFile,
    maskFile,
    modelPng,
    maskPng,
    objectAlpha: objectAlpha(),
  }
}

export async function readReproPixels(fixture: ReproFixture): Promise<{
  source: RgbaPixels
  model: RgbaPixels
}> {
  return {
    source: await readRgba(fixture.sourceFile),
    model: await readRgba(fixture.modelFile),
  }
}
