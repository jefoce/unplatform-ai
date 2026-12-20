import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { readMaskRaw, readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMask } from '@/server/tools/mask/post-process'

export const WIDTH = 160
export const HEIGHT = 120
export const SCAN_Y = 45
export const MASK = { x: 50, y: 40, width: 60, height: 50 }
const OBJECT = { x: 70, y: 55, width: 20, height: 20 }

export const CROP_DIR = path.join(os.tmpdir(), 'mask-seam-proof-crops')

export type FixtureKind = 'blurred' | 'textured' | 'lift' | 'outlier'
export const FIXTURE_KINDS = ['blurred', 'textured', 'lift', 'outlier'] as const

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface Color {
  r: number
  g: number
  b: number
}

function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function rampColor(x: number, y: number): Color {
  return {
    r: 40 + Math.round((160 * x) / (WIDTH - 1)),
    g: 50 + Math.round((120 * y) / (HEIGHT - 1)),
    b: 90 + Math.round((40 * (x + y)) / (WIDTH + HEIGHT - 2)),
  }
}

function baseColor(kind: FixtureKind, x: number, y: number): Color {
  const ramp = rampColor(x, y)

  if (kind !== 'textured') {
    return ramp
  }

  const noise = ((x * 7 + y * 13) % 31) - 15

  return { r: ramp.r + noise, g: ramp.g + noise, b: ramp.b - noise }
}

function modelColor(kind: FixtureKind, x: number, y: number): Color {
  const base = rampColor(x, y)

  if (kind === 'lift') {
    const lift = inside(MASK, x, y) ? 12 : 0

    return { r: base.r + lift, g: base.g + lift, b: base.b + lift }
  }

  if (kind === 'outlier') {
    const outlier = x < 20 ? 30 : 0

    return outlier === 0
      ? {
          r: Math.round(base.r * 1.1) + 5,
          g: Math.round(base.g * 1.1) + 5,
          b: Math.round(base.b * 1.1) + 5,
        }
      : { r: 30, g: 30, b: 30 }
  }

  if (inside(OBJECT, x, y)) {
    return { r: 235, g: 55, b: 45 }
  }

  return {
    r: Math.round(base.r * 1.12) + 6,
    g: Math.round(base.g * 1.12) + 2,
    b: Math.round(base.b * 1.12) - 2,
  }
}

async function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

async function baseLayer(kind: FixtureKind): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const color = baseColor(kind, x, y)
      const offset = (y * WIDTH + x) * 4

      data[offset] = color.r
      data[offset + 1] = color.g
      data[offset + 2] = color.b
      data[offset + 3] = 255
    }
  }

  const png = await rawPng(data)

  if (kind === 'blurred') {
    return sharp(png).blur(5).png().toBuffer()
  }

  return png
}

async function modelLayer(kind: FixtureKind): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const color = modelColor(kind, x, y)
      const offset = (y * WIDTH + x) * 4

      data[offset] = color.r
      data[offset + 1] = color.g
      data[offset + 2] = color.b
      data[offset + 3] = 255
    }
  }

  return rawPng(data)
}

async function maskLayer(): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if (!inside(MASK, x, y)) {
        continue
      }

      const offset = (y * WIDTH + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return rawPng(data)
}

/**
 * Writes the base, model and mask PNGs of one seam fixture.
 * Returns the temp folder that holds them.
 */
export async function writeFixture(kind: FixtureKind): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `mask-seam-proof-${kind}-`))

  await fs.writeFile(path.join(root, 'base.png'), await baseLayer(kind))
  await fs.writeFile(path.join(root, 'model.png'), await modelLayer(kind))
  await fs.writeFile(path.join(root, 'mask.png'), await maskLayer())

  return root
}

async function compositePng(root: string): Promise<Buffer> {
  return compositeMaskResult({
    sourceFile: path.join(root, 'base.png'),
    result: await fs.readFile(path.join(root, 'model.png')),
    masks: [{ png: await fs.readFile(path.join(root, 'mask.png')) }],
    featherPx: 0,
    isGuide: true,
  })
}

/**
 * Composite of one fixture as raw RGBA pixels.
 */
export async function compositeRaw(root: string): Promise<Buffer> {
  return sharp(await compositePng(root))
    .ensureAlpha()
    .raw()
    .toBuffer()
}

/**
 * Base of one fixture as raw RGBA pixels.
 */
export async function baseRaw(root: string): Promise<RgbaPixels> {
  return readRgba(path.join(root, 'base.png'))
}

/**
 * Final feathered mask of one fixture, computed the way the composite does.
 */
export async function finalAlpha(root: string): Promise<Uint8Array> {
  const source = await readRgba(path.join(root, 'base.png'))
  const model = await readRgba(path.join(root, 'model.png'))
  const area = await maskRaw(root)

  fitModelColour({ source, model, area, isFullFrame: true, isGuide: true })

  return buildFinalMask({ source, model, area, isFullFrame: true })
}

/**
 * Model of one fixture as raw RGBA pixels.
 */
export async function modelRaw(root: string): Promise<RgbaPixels> {
  return readRgba(path.join(root, 'model.png'))
}

/**
 * Mask of one fixture as a 0 or 255 alpha plane.
 */
export async function maskRaw(root: string): Promise<Uint8Array> {
  return readMaskRaw({
    png: await fs.readFile(path.join(root, 'mask.png')),
    width: WIDTH,
    height: HEIGHT,
  })
}

export function pixelAt(data: Buffer, x: number, y: number): [number, number, number] {
  const offset = (y * WIDTH + x) * 4

  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0]
}

/**
 * Raw adjacent change across the hard mask edge, one level per pixel.
 * The blurred gradient hides a one-pixel step, so this is the seam itself.
 */
export function boundaryStep(data: Buffer): number {
  const x = MASK.x + MASK.width - 1
  let max = 0

  for (const channel of [0, 1, 2]) {
    const here = data[(SCAN_Y * WIDTH + x) * 4 + channel] ?? 0
    const next = data[(SCAN_Y * WIDTH + x + 1) * 4 + channel] ?? 0

    max = Math.max(max, Math.abs(next - here))
  }

  return max
}

/**
 * Largest adjacent change along the scanline around the mask edge, low
 * frequencies only, so a visible step stands out from the base texture.
 */
export async function boundaryGradient(data: Buffer): Promise<number> {
  const blurred = await sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .blur(8)
    .raw()
    .toBuffer()

  let max = 0

  for (let x = MASK.x - 8; x < MASK.x + MASK.width + 8; x += 1) {
    for (const channel of [0, 1, 2]) {
      const here = blurred[(SCAN_Y * WIDTH + x) * 4 + channel] ?? 0
      const next = blurred[(SCAN_Y * WIDTH + x + 1) * 4 + channel] ?? 0

      max = Math.max(max, Math.abs(next - here))
    }
  }

  return max
}

/**
 * 400 percent crops of the base and the composite around the mask edge.
 */
export async function writeCrops(root: string, kind: FixtureKind): Promise<string[]> {
  const outDir = path.join(CROP_DIR, kind)
  const composite = await compositePng(root)
  const paths = [path.join(outDir, 'base-400.png'), path.join(outDir, 'composite-400.png')]
  const box = { left: 80, top: 30, width: 45, height: 55 }

  await fs.mkdir(outDir, { recursive: true })

  await sharp(path.join(root, 'base.png'))
    .extract(box)
    .resize(180, 220, { kernel: 'nearest' })
    .png()
    .toFile(paths[0] as string)

  await sharp(composite)
    .extract(box)
    .resize(180, 220, { kernel: 'nearest' })
    .png()
    .toFile(paths[1] as string)

  return paths
}
