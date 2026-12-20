import 'server-only'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import { fullFrameFor, type MaskFrame } from '@/core/mask/frame'
import { maskBounds } from '@/core/tools/mask/masks'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { ensureAligned } from './align-guard'
import { fitModelColour } from './colour-fit'
import { finalFeatherPx } from './final-feather'
import { readMaskAlpha, readMaskRaw, readRgba, type RgbaPixels } from './pixels'
import { buildFinalMaskDebug, type FinalMaskDebug } from './post-process'
import { blendPyramid } from './pyramid-blend'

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

  /**
   * What the request carried. Absent means legacy size-based handling.
   */
  frame?: MaskFrame

  /**
   * Requested aspect, used to derive the frame for a legacy guide run.
   */
  aspect?: string

  /**
   * Reject the composite when the mapped model does not align.
   */
  guard?: boolean

  /**
   * Receives the final region, alpha and the numbers of a guide run.
   */
  onMaskDebug?: (debug: FinalMaskDebug) => void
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
  frame: MaskFrame | null
}

interface ModelLayer {
  pixels: RgbaPixels
  isFullFrame: boolean
}

interface FramedLayerParams {
  result: Buffer
  frame: MaskFrame
}

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }

/**
 * Applies the recorded source-to-request transform in reverse. A full frame is
 * scaled to the padded frame then cropped back to the source, an area crop is
 * scaled into its box. A full frame is never contained into a box.
 */
async function readFramedLayer(params: FramedLayerParams): Promise<ModelLayer> {
  const { result, frame } = params
  const box = frame.box

  if (frame.mode === 'area-crop' && !isNil(box)) {
    const sized = await sharpQueue.run(() => {
      return sharp(result, SHARP_INPUT_OPTIONS)
        .resize({ width: box.width, height: box.height, fit: 'fill' })
        .png()
        .toBuffer()
    })

    const placed = await sharpQueue.run(() => {
      return sharp(sized, SHARP_INPUT_OPTIONS)
        .extend({
          top: box.y,
          left: box.x,
          bottom: frame.sourceHeight - box.y - box.height,
          right: frame.sourceWidth - box.x - box.width,
          background: TRANSPARENT,
        })
        .ensureAlpha()
        .png()
        .toBuffer()
    })

    return { pixels: await readRgba(placed), isFullFrame: false }
  }

  const scaled = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS)
      .resize({ width: frame.frameWidth, height: frame.frameHeight, fit: 'fill' })
      .png()
      .toBuffer()
  })

  const cropped = await sharpQueue.run(() => {
    return sharp(scaled, SHARP_INPUT_OPTIONS)
      .extract({
        left: frame.padX,
        top: frame.padY,
        width: frame.sourceWidth,
        height: frame.sourceHeight,
      })
      .ensureAlpha()
      .png()
      .toBuffer()
  })

  return { pixels: await readRgba(cropped), isFullFrame: true }
}

/**
 * Legacy fallback with no frame data: same aspect fills the source, any other
 * aspect goes into the area box, as before the frame was recorded.
 */
async function readLegacyLayer(params: ModelLayerParams): Promise<ModelLayer> {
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
        background: TRANSPARENT,
      })
      .extend({
        top: box.top,
        left: box.left,
        bottom: height - box.top - box.height,
        right: width - box.left - box.width,
        background: TRANSPARENT,
      })
      .ensureAlpha()
      .png()
      .toBuffer()
  })

  return { pixels: await readRgba(placed), isFullFrame: false }
}

async function readModelLayer(params: ModelLayerParams): Promise<ModelLayer> {
  const { frame } = params

  if (!isNil(frame)) {
    return readFramedLayer({ result: params.result, frame })
  }

  return readLegacyLayer(params)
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

interface DeriveFrameParams {
  isGuide?: boolean
  aspect?: string
  width: number
  height: number
}

/**
 * A legacy guide record has no stored frame, so derive it from the requested
 * aspect and the source size. Other transports keep the size-based fallback.
 */
function deriveFrame(params: DeriveFrameParams): MaskFrame | null {
  const { isGuide, aspect, width, height } = params

  if (isGuide !== true) {
    return null
  }

  return fullFrameFor({ source: { width, height }, aspect: aspect ?? '' })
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

  const frame = params.frame ?? deriveFrame({ isGuide, aspect: params.aspect, width, height })
  const layer = await readModelLayer({ result, box, size: { width, height }, frame })
  const model = layer.pixels

  if (isGuide === true) {
    fitModelColour({ source, model, area, isFullFrame: layer.isFullFrame, isGuide: true })

    if (params.guard === true) {
      ensureAligned({ source, model, area, width, height })
    }

    const debug = buildFinalMaskDebug({ source, model, area, isFullFrame: layer.isFullFrame })

    params.onMaskDebug?.(debug)

    return encode(blendPyramid({ source, model, alpha: debug.alpha }), { width, height })
  }

  fitModelColour({ source, model, area, isFullFrame: layer.isFullFrame, isGuide: false })

  // A native or api full frame maps the whole model output back, so the same
  // mapping guard applies when the run asks for it.
  if (params.guard === true && layer.isFullFrame) {
    ensureAligned({ source, model, area, width, height })
  }

  const edgeFeatherPx = Math.max(featherPx, finalFeatherPx(width, height))

  const alphas = await Promise.all(
    masks.map((mask) => {
      return readMaskAlpha({ png: mask.png, width, height, featherPx: edgeFeatherPx })
    }),
  )

  const alpha = unionAlpha(alphas)

  return encode(blendPyramid({ source, model, alpha }), { width, height })
}
