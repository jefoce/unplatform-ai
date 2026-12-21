import 'server-only'

import { isNil } from 'lodash-es'

import { type MaskBlending, maskBlendingOf } from '@/core/mask/blending'
import type { MaskCompositeReport } from '@/core/mask/composite-report'
import { fullFrameFor, type MaskFrame } from '@/core/mask/frame'
import { maskBounds } from '@/core/tools/mask/masks'

import sharp, { sharpQueue } from '../../media/sharp'
import { ensureAligned } from './align-guard'
import { maskBorderBandPx, maskBorderRegionShortSide, mixMaskBorder } from './border-mix'
import { fitModelColour } from './colour-fit'
import { finalFeatherPx } from './final-feather'
import { type ImageSize, type PixelBox, pixelBox, readModelLayer } from './model-layer'
import { readMaskAlpha, readMaskRaw, readRgba, type RgbaPixels } from './pixels'
import { buildFinalMaskDebug, type FinalMaskDebug } from './post-process'
import { blendPyramid } from './pyramid-blend'
import { safeMarginPx } from './safe-margin'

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
   * Blend mode of the composite. Absent means natural.
   */
  blending?: MaskBlending

  /**
   * Receives the final region, alpha and the numbers of a guide run.
   */
  onMaskDebug?: (debug: FinalMaskDebug) => void

  /**
   * Receives the blend steps of the last composite.
   */
  onMaskReport?: (report: MaskCompositeReport) => void
}

interface BlendStageParams {
  options: CompositeMaskResultParams
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  isGuide: boolean
}

interface CompositeStageParams {
  options: CompositeMaskResultParams
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean
  width: number
  height: number
  featherPx: number
  masks: readonly CompositeMask[]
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

function simpleMaskReport(isGuide: boolean): MaskCompositeReport {
  const color = isGuide ? 'matched' : 'none'

  return {
    blending: 'simple',
    edge: 'feather',
    blend: 'feather',
    color,
    seam: 'skipped',
    seamReason: 'simple mode',
  }
}

function naturalMaskReport(isGuide: boolean): MaskCompositeReport {
  const color = isGuide ? 'matched' : 'none'

  return {
    blending: 'natural',
    edge: 'feather',
    blend: 'border',
    color,
    seam: 'skipped',
  }
}

async function blendAndEncode(params: BlendStageParams): Promise<Buffer> {
  const { options, source, model, alpha, width, height, bandPx, isGuide } = params
  const blending = maskBlendingOf(options.blending)
  const base = blendPyramid({ source, model, alpha })

  if (blending === 'simple') {
    options.onMaskReport?.(simpleMaskReport(isGuide))

    return encode(base, { width, height })
  }

  const mixed = mixMaskBorder({ source, base, alpha, width, height, bandPx })

  options.onMaskReport?.(naturalMaskReport(isGuide))

  return encode(mixed, { width, height })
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

async function compositeGuide(params: CompositeStageParams): Promise<Buffer> {
  const { options, source, model, area, isFullFrame, width, height } = params

  fitModelColour({ source, model, area, isFullFrame })

  if (options.guard === true) {
    ensureAligned({ source, model, area, width, height })
  }

  const debug = buildFinalMaskDebug({ source, model, area, isFullFrame })

  options.onMaskDebug?.(debug)

  const bandPx = maskBorderBandPx({
    // The guide band follows the change-aware region after growth, not the mask box.
    shortSide: maskBorderRegionShortSide({ alpha: debug.region, width, height }),
    marginPx: debug.marginPx,
  })

  return blendAndEncode({
    options,
    source,
    model,
    alpha: debug.alpha,
    width,
    height,
    bandPx,
    isGuide: true,
  })
}

async function compositePlane(params: CompositeStageParams): Promise<Buffer> {
  const { options, source, model, area, isFullFrame, width, height, featherPx, masks } = params

  // A native or api full frame maps the whole model output back, so the same
  // mapping guard applies when the run asks for it.
  if (options.guard === true && isFullFrame) {
    ensureAligned({ source, model, area, width, height })
  }

  const edgeFeatherPx = Math.max(featherPx, finalFeatherPx(width, height))

  const alphas = await Promise.all(
    masks.map((mask) => {
      return readMaskAlpha({ png: mask.png, width, height, featherPx: edgeFeatherPx })
    }),
  )

  const alpha = unionAlpha(alphas)
  const marginPx = safeMarginPx({ area, width, height })

  const bandPx = maskBorderBandPx({
    // A plane run has no change region, so its feathered mask support is the region.
    shortSide: maskBorderRegionShortSide({ alpha, width, height }),
    marginPx,
  })

  return blendAndEncode({
    options,
    source,
    model,
    alpha,
    width,
    height,
    bandPx,
    isGuide: false,
  })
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

  const stage: CompositeStageParams = {
    options: params,
    source,
    model: layer.pixels,
    area,
    isFullFrame: layer.isFullFrame,
    width,
    height,
    featherPx,
    masks,
  }

  if (isGuide === true) {
    return compositeGuide(stage)
  }

  return compositePlane(stage)
}
