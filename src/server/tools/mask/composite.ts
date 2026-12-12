import 'server-only'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import { maskBounds } from '@/core/tools/mask/masks'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { matchModelColour } from './colour-fit'
import { readMaskAlpha, readMaskRaw, readRgba, type RgbaPixels } from './pixels'
import { buildFinalMask } from './post-process'

interface ImageSize {
  width: number
  height: number
}

interface CompositeMask {
  png: Buffer
}

export interface CompositeMaskResultParams {
  sourceFile: string
  result: Buffer
  masks: readonly CompositeMask[]
  featherPx: number

  /**
   * A guide run needs the colour match and the change-aware region.
   */
  isGuide?: boolean
}

/**
 * Union alpha of every mask, one byte per pixel.
 */
function unionAlpha(masks: readonly Uint8Array[]): Uint8Array {
  const first = masks[0] ?? new Uint8Array(0)
  const out = new Uint8Array(first.length)

  for (const mask of masks) {
    for (const [index, value] of mask.entries()) {
      out[index] = Math.max(out[index] ?? 0, value)
    }
  }

  return out
}

interface PasteParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
}

function paste(params: PasteParams): Buffer {
  const { source, model, alpha } = params

  const out = Buffer.from(source.data)

  for (const [pixel, value] of alpha.entries()) {
    if (value === 0) {
      continue
    }

    const offset = pixel * 4
    const modelAlpha = model.data[offset + 3] ?? 255
    // A contained model layer is transparent outside the area box, so skip it.
    const ratio = (value / 255) * (modelAlpha / 255)

    for (let channel = 0; channel < 4; channel += 1) {
      const index = offset + channel
      const modelValue = model.data[index] ?? 0
      const sourceValue = source.data[index] ?? 0

      out[index] = Math.round(modelValue * ratio + sourceValue * (1 - ratio))
    }
  }

  return out
}

function encode(out: Buffer, size: ImageSize): Promise<Buffer> {
  return sharpQueue.run(() => {
    return sharp(out, { raw: { width: size.width, height: size.height, channels: 4 } })
      .png()
      .toBuffer()
  })
}

/**
 * Whether two sizes keep the same aspect within one percent.
 */
function hasSameAspect(first: ImageSize, second: ImageSize): boolean {
  if (first.height === 0 || second.height === 0) {
    return true
  }

  const firstAspect = first.width / first.height
  const secondAspect = second.width / second.height

  return Math.abs(firstAspect - secondAspect) <= Math.max(firstAspect, secondAspect) * 0.01
}

interface PixelBox {
  left: number
  top: number
  width: number
  height: number
}

interface PixelBoxParams {
  rect: MaskAreaRect
  width: number
  height: number
}

/**
 * Turns the normalized mask bounds into pixel edges inside the frame.
 */
function pixelBox(params: PixelBoxParams): PixelBox {
  const { rect, width, height } = params
  const left = Math.round(rect.x * width)
  const top = Math.round(rect.y * height)

  return {
    left,
    top,
    width: Math.max(1, Math.min(Math.round(rect.w * width), width - left)),
    height: Math.max(1, Math.min(Math.round(rect.h * height), height - top)),
  }
}

interface ModelLayerParams {
  result: Buffer
  box: PixelBox | null
  size: ImageSize
}

interface ModelLayer {
  pixels: RgbaPixels
  isFullFrame: boolean
}

/**
 * Scales a same aspect model output over the frame, and every other aspect
 * into the area box so it is never stretched over the whole frame.
 * Only a full-frame layer can show a change that crosses the area edge.
 */
async function readModelLayer(params: ModelLayerParams): Promise<ModelLayer> {
  const { result, box, size } = params
  const { width, height } = size

  const metadata = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS).metadata()
  })

  const modelSize = { width: metadata.width ?? width, height: metadata.height ?? height }

  if (isNil(box) || hasSameAspect(modelSize, size)) {
    const resized = await sharpQueue.run(() => {
      return sharp(result, SHARP_INPUT_OPTIONS)
        .resize({ width, height, fit: 'fill' })
        .ensureAlpha()
        .png()
        .toBuffer()
    })

    return { pixels: await readRgba(resized), isFullFrame: true }
  }

  const placed = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS)
      .resize({
        width: box.width,
        height: box.height,
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .extend({
        top: box.top,
        left: box.left,
        bottom: height - box.top - box.height,
        right: width - box.left - box.width,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .ensureAlpha()
      .png()
      .toBuffer()
  })

  return { pixels: await readRgba(placed), isFullFrame: false }
}

interface HardAlphaParams {
  masks: readonly CompositeMask[]
  width: number
  height: number
}

/**
 * Hard one-byte alpha of every mask, before any feather.
 */
async function hardAlpha(params: HardAlphaParams): Promise<Uint8Array> {
  const { masks, width, height } = params

  const raws = await Promise.all(
    masks.map((mask) => {
      return readMaskRaw({ png: mask.png, width, height })
    }),
  )

  return unionAlpha(raws)
}

/**
 * Pastes the model result only where the final mask is set, so every pixel
 * outside it stays exactly as it was in the source.
 */
export async function compositeMaskResult(params: CompositeMaskResultParams): Promise<Buffer> {
  const { sourceFile, result, masks, featherPx, isGuide } = params
  const source = await readRgba(sourceFile)
  const { width, height } = source
  const area = await hardAlpha({ masks, width, height })
  const bounds = maskBounds({ mask: area, width, height })
  let box: PixelBox | null = null

  if (!isNil(bounds)) {
    box = pixelBox({ rect: bounds, width, height })
  }

  const layer = await readModelLayer({ result, box, size: { width, height } })
  const model = layer.pixels

  if (isGuide === true) {
    matchModelColour({ source, model, area })

    const alpha = buildFinalMask({ source, model, area, isFullFrame: layer.isFullFrame })

    return encode(paste({ source, model, alpha }), { width, height })
  }

  const alphas = await Promise.all(
    masks.map((mask) => {
      return readMaskAlpha({ png: mask.png, width, height, featherPx })
    }),
  )

  const alpha = unionAlpha(alphas)

  return encode(paste({ source, model, alpha }), { width, height })
}
