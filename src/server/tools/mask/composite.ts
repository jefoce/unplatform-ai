import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_BLEND_METHOD } from '@/core/mask/blend-method'
import type { MaskCompositeReport } from '@/core/mask/composite-report'
import { fullFrameFor, type MaskFrame } from '@/core/mask/frame'
import { maskBounds } from '@/core/tools/mask/masks'

import sharp, { sharpQueue } from '../../media/sharp'
import { ensureAligned } from './align-guard'
import { blendBandPoisson } from './band-poisson'
import { fitModelColour } from './colour-fit'
import { finalFeatherPx } from './final-feather'
import { MASK_GRAIN_SEED, matchMaskGrain } from './grain-match'
import type { MaskMattingEdge } from './matting-edge'
import { resolveMaskEdgeAlpha } from './matting-edge-provider'
import { type ImageSize, type PixelBox, pixelBox, readModelLayer } from './model-layer'
import { readMaskAlpha, readMaskRaw, readRgba } from './pixels'
import { buildFinalMaskDebug, type FinalMaskDebug } from './post-process'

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

  /**
   * Receives the edge decision of the composite.
   */
  onMaskReport?: (report: MaskCompositeReport) => void

  /**
   * Matting runner for the feather band. Tests inject a deterministic one.
   */
  mattingEdge?: MaskMattingEdge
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

    const edge = await resolveMaskEdgeAlpha({
      geometric: debug.alpha,
      model,
      width,
      height,
      bandPx: debug.featherPx,
      mattingEdge: params.mattingEdge,
    })

    const grain = matchMaskGrain({ source, model, mask: debug.alpha, seed: MASK_GRAIN_SEED })

    params.onMaskDebug?.({ ...debug, alpha: edge.alpha })
    params.onMaskReport?.({ ...edge.report, blend: MASK_BLEND_METHOD, seam: 'matched', grain })

    return encode(blendBandPoisson({ source, model, alpha: edge.alpha, geometric: debug.alpha }), {
      width,
      height,
    })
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

  const geometric = unionAlpha(alphas)

  const edge = await resolveMaskEdgeAlpha({
    geometric,
    model,
    width,
    height,
    bandPx: edgeFeatherPx,
    mattingEdge: params.mattingEdge,
  })

  const grain = matchMaskGrain({ source, model, mask: geometric, seed: MASK_GRAIN_SEED })

  params.onMaskReport?.({ ...edge.report, blend: MASK_BLEND_METHOD, seam: 'matched', grain })

  return encode(blendBandPoisson({ source, model, alpha: edge.alpha, geometric }), {
    width,
    height,
  })
}
