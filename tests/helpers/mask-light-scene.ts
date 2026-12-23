import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Color {
  r: number
  g: number
  b: number
  a?: number
}

export type PixelFn = (x: number, y: number) => Color

interface SceneParams {
  width: number
  height: number
  mask: Rect
  source: PixelFn
  model: PixelFn
  blending?: 'natural' | 'simple'
  isGuide?: boolean
}

export interface SceneComposite {
  data: Buffer
  width: number
  height: number
}

export interface SceneResult {
  composite: SceneComposite
  source: RgbaPixels
  report: MaskCompositeReport | null
  debug: FinalMaskDebug | null
}

interface LayerParams {
  width: number
  height: number
  pixel: PixelFn
}

interface MaskPngParams {
  width: number
  height: number
  rect: Rect
}

interface MaskDistanceParams {
  mask: Rect
  x: number
  y: number
}

interface GlowParams extends MaskDistanceParams {
  amplitude: number
  falloff: number
}

interface LightColorParams {
  width: number
  x: number
  mask: Rect
  amplitude: number
  falloff: number
  y: number
}

export function inside(rect: Rect, x: number, y: number): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

export function plainSource(width: number, x: number): Color {
  const value = 150 + Math.round((20 * x) / Math.max(1, width - 1))

  return { r: value, g: value, b: value + 4 }
}

export function maskDistance(params: MaskDistanceParams): number {
  const { mask, x, y } = params
  const dx = Math.max(mask.x - x, 0, x - (mask.x + mask.width - 1))
  const dy = Math.max(mask.y - y, 0, y - (mask.y + mask.height - 1))

  return Math.hypot(dx, dy)
}

export function glowAt(params: GlowParams): number {
  const { mask, x, y, amplitude, falloff } = params
  const distance = maskDistance({ mask, x, y })

  return Math.round(amplitude * Math.exp(-distance / falloff))
}

export function lightColor(params: LightColorParams): Color {
  const { width, x, mask, amplitude, falloff, y } = params
  const base = plainSource(width, x)
  const glow = glowAt({ mask, x, y, amplitude, falloff })

  return { r: base.r + glow, g: base.g + glow, b: base.b + glow }
}

function layerPng(params: LayerParams): Promise<Buffer> {
  const { width, height, pixel } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = pixel(x, y)
      const offset = (y * width + x) * 4

      data[offset] = Math.min(255, Math.max(0, Math.round(color.r)))
      data[offset + 1] = Math.min(255, Math.max(0, Math.round(color.g)))
      data[offset + 2] = Math.min(255, Math.max(0, Math.round(color.b)))
      data[offset + 3] = color.a ?? 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

function maskPng(params: MaskPngParams): Promise<Buffer> {
  const { width, height, rect } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const offset = (y * width + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

export async function compositeScene(params: SceneParams): Promise<SceneResult> {
  const { width, height, mask, source, model, blending, isGuide } = params
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-light-spill-'))

  try {
    const sourceFile = path.join(root, 'base.png')

    await fs.writeFile(sourceFile, await layerPng({ width, height, pixel: source }))

    const result = await layerPng({ width, height, pixel: model })
    const maskBytes = await maskPng({ width, height, rect: mask })
    let report: MaskCompositeReport | null = null
    let debug: FinalMaskDebug | null = null

    const png = await compositeMaskResult({
      sourceFile,
      result,
      masks: [{ png: maskBytes }],
      featherPx: 0,
      isGuide: isGuide ?? true,
      blending,
      onMaskReport: (snapshot) => {
        report = snapshot
      },
      onMaskDebug: (snapshot) => {
        debug = snapshot
      },
    })

    const { data, info } = await sharp(png)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    return {
      composite: { data, width: info.width, height: info.height },
      source: await readRgba(sourceFile),
      report,
      debug,
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
}
