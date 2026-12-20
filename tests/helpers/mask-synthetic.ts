import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { readMaskRaw, readRgba } from '@/server/tools/mask/pixels'
import { buildFinalMask } from '@/server/tools/mask/post-process'

const WIDTH = 128
const HEIGHT = 128

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Point {
  x: number
  y: number
}

interface PixelParams {
  x: number
  y: number
}

interface LayerParams {
  pixel: (point: Point) => [number, number, number]
}

interface DistanceParams {
  root: string
  x: number
  y: number
}

interface SeamParams {
  root: string
  y: number
}

interface Seam {
  seam: number
  base: number
}

/**
 * Base colours: a mild ramp so the seam metric has a real slope.
 */
function basePixel(params: PixelParams): [number, number, number] {
  const { x, y } = params

  return [60 + Math.round(x * 0.5), 70 + Math.round(y * 0.5), 110]
}

/**
 * Model output: the base brightened and tinted blue, plus an object that
 * crosses both edges of the first box.
 */
function modelPixel(params: PixelParams): [number, number, number] {
  const { x, y } = params
  const [r, g, b] = basePixel({ x, y })

  if (x >= 40 && x < 100 && y >= 36 && y < 92) {
    return [255, 0, 0]
  }

  return [Math.round(r * 1.15), Math.round(g * 1.15), Math.round(b * 1.15 + 30)]
}

function layer(params: LayerParams): Promise<Buffer> {
  const { pixel } = params
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const [r, g, b] = pixel({ x, y })
      const offset = (y * WIDTH + x) * 4

      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

function polyMask(rects: readonly Rect[]): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (const rect of rects) {
    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        const offset = (y * WIDTH + x) * 4

        data[offset] = 255
        data[offset + 1] = 255
        data[offset + 2] = 255
        data[offset + 3] = 255
      }
    }
  }

  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

/**
 * Writes base, model and mask into a fresh temp dir and returns it.
 */
export async function createSynthetic(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-guide-synthetic-'))

  await fs.writeFile(path.join(root, 'base.png'), await layer({ pixel: basePixel }))
  await fs.writeFile(path.join(root, 'model.png'), await layer({ pixel: modelPixel }))

  await fs.writeFile(
    path.join(root, 'mask.png'),
    await polyMask([
      { x: 60, y: 48, width: 24, height: 32 },
      { x: 8, y: 8, width: 16, height: 16 },
    ]),
  )

  return root
}

interface MaskPng {
  png: Buffer
}

interface MaskUnionSize {
  width: number
  height: number
}

export async function maskUnion(
  masks: readonly MaskPng[],
  size: MaskUnionSize,
): Promise<Uint8Array> {
  const out = new Uint8Array(size.width * size.height)

  for (const mask of masks) {
    const data = await sharp(mask.png).greyscale().raw().toBuffer()

    for (const [index, value] of data.entries()) {
      out[index] = Math.max(out[index] ?? 0, value)
    }
  }

  return out
}

export function pixelAt(data: Buffer, x: number, y: number): [number, number, number] {
  const offset = (y * WIDTH + x) * 4

  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0]
}

async function compositeSynthetic(root: string): Promise<Buffer> {
  const model = await fs.readFile(path.join(root, 'model.png'))
  const mask = await fs.readFile(path.join(root, 'mask.png'))

  return compositeMaskResult({
    sourceFile: path.join(root, 'base.png'),
    result: model,
    masks: [{ png: mask }],
    featherPx: 0,
    isGuide: true,
  })
}

export async function rawComposite(root: string): Promise<Buffer> {
  return sharp(await compositeSynthetic(root))
    .ensureAlpha()
    .raw()
    .toBuffer()
}

/**
 * Pixels where the final mask is zero must still equal the base exactly.
 */
export async function countOutsideMismatch(root: string): Promise<number> {
  const composite = await rawComposite(root)
  const source = await readRgba(path.join(root, 'base.png'))
  const model = await readRgba(path.join(root, 'model.png'))
  const maskPng = await fs.readFile(path.join(root, 'mask.png'))
  const area = await readMaskRaw({ png: maskPng, width: WIDTH, height: HEIGHT })
  const areaMask = new Uint8Array(area.length)

  for (const [index, value] of area.entries()) {
    areaMask[index] = value
  }

  fitModelColour({ source, model, area: areaMask, isFullFrame: true, isGuide: true })

  const final = buildFinalMask({ source, model, area: areaMask, isFullFrame: true })
  let differing = 0

  for (const [index, value] of final.entries()) {
    if (value !== 0) {
      continue
    }

    const offset = index * 4

    for (let channel = 0; channel < 3; channel += 1) {
      if ((composite[offset + channel] ?? 0) !== (source.data[offset + channel] ?? 0)) {
        differing += 1
        break
      }
    }
  }

  return differing
}

export async function labDistanceAt(params: DistanceParams): Promise<number> {
  const { root, x, y } = params
  const composite = await rawComposite(root)
  const source = await sharp(path.join(root, 'base.png')).ensureAlpha().raw().toBuffer()
  const [r, g, b] = pixelAt(composite, x, y)
  const [br, bg, bb] = pixelAt(source, x, y)

  return deltaE76(rgbToLab([r, g, b]), rgbToLab([br, bg, bb]))
}

function maxAdjacent(data: Buffer, y: number): number {
  let max = 0

  for (let x = 1; x < WIDTH; x += 1) {
    const previous = pixelAt(data, x - 1, y)
    const current = pixelAt(data, x, y)

    for (const [channel, value] of current.entries()) {
      max = Math.max(max, Math.abs(value - (previous[channel] ?? 0)))
    }
  }

  return max
}

export async function seamGradient(params: SeamParams): Promise<Seam> {
  const { root, y } = params
  const composite = await rawComposite(root)
  const source = await sharp(path.join(root, 'base.png')).ensureAlpha().raw().toBuffer()

  return { seam: maxAdjacent(composite, y), base: maxAdjacent(source, y) }
}
