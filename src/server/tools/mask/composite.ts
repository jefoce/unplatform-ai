import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_BLEND_METHOD } from '@/core/mask/blend-method'
import { type MaskBlending, maskBlendingOf } from '@/core/mask/blending'
import type { MaskCompositeGrain, MaskCompositeReport } from '@/core/mask/composite-report'
import { fullFrameFor, type MaskFrame } from '@/core/mask/frame'
import { maskBounds } from '@/core/tools/mask/masks'

import sharp, { sharpQueue } from '../../media/sharp'
import type { CleanUpExecutor } from '../clean-up/engine'
import { ensureAligned } from './align-guard'
import { blendBandPoisson } from './band-poisson'
import { fitModelColour } from './colour-fit'
import { finalFeatherPx } from './final-feather'
import { MASK_GRAIN_SEED, matchMaskGrain } from './grain-match'
import type { MaskMattingEdge } from './matting-edge'
import { resolveMaskEdgeAlpha } from './matting-edge-provider'
import { type ImageSize, type PixelBox, pixelBox, readModelLayer } from './model-layer'
import { readMaskAlpha, readMaskRaw, readRgba, type RgbaPixels } from './pixels'
import { buildFinalMaskDebug, buildMaskFromArea, type FinalMaskDebug } from './post-process'
import { blendPyramid } from './pyramid-blend'
import { repairMaskSeam } from './seam-repair'

interface CompositeMask {
  png: Buffer
}

export interface CompositeMaskResultParams {
  sourceFile: string
  result: Buffer
  masks: readonly CompositeMask[]
  featherPx: number

  /**
   * Natural runs every available blend step. Simple keeps the legacy feather.
   */
  blending?: MaskBlending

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

  /**
   * Clean up executor for seam repair. Tests inject a deterministic one.
   */
  seamExecutor?: CleanUpExecutor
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

interface SeamReasonFields {
  seamReason?: string
}

function seamReasonFields(reason?: string): SeamReasonFields {
  if (isNil(reason)) {
    return {}
  }

  return { seamReason: reason }
}

interface FinishCompositeParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  geometric: Uint8Array
  edgeReport: MaskCompositeReport
  grain: MaskCompositeGrain
  size: ImageSize
  executor?: CleanUpExecutor
  onMaskReport?: (report: MaskCompositeReport) => void
}

async function finishComposite(params: FinishCompositeParams): Promise<Buffer> {
  const { source, model, alpha, geometric, edgeReport, grain, size, executor, onMaskReport } =
    params

  const blended = blendBandPoisson({ source, model, alpha, geometric })

  const seam = await repairMaskSeam({
    composite: { data: blended, ...size },
    source,
    mask: geometric,
    executor,
  })

  onMaskReport?.({
    ...edgeReport,
    blending: 'natural',
    blend: MASK_BLEND_METHOD,
    color: 'matched',
    seam: seam.seam,
    ...seamReasonFields(seam.seamReason),
    grain,
  })

  return encode(seam.pixels, size)
}

function simpleMaskReport(color: 'matched' | 'none'): MaskCompositeReport {
  return {
    blending: 'simple',
    edge: 'feather',
    blend: 'feather',
    color,
    seam: 'skipped',
    seamReason: 'simple mode',
  }
}

interface GuideStageParams {
  options: CompositeMaskResultParams
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean
  width: number
  height: number
}

async function compositeGuide(params: GuideStageParams): Promise<Buffer> {
  const { options, source, model, area, isFullFrame, width, height } = params

  fitModelColour({ source, model, area, isFullFrame, isGuide: true })

  if (options.guard === true) {
    ensureAligned({ source, model, area, width, height })
  }

  const debug = buildFinalMaskDebug({ source, model, area, isFullFrame })

  if (maskBlendingOf(options.blending) === 'simple') {
    options.onMaskDebug?.(debug)

    options.onMaskReport?.(simpleMaskReport('matched'))

    return encode(blendPyramid({ source, model, alpha: debug.alpha }), { width, height })
  }

  const edge = await resolveMaskEdgeAlpha({
    geometric: debug.alpha,
    model,
    width,
    height,
    bandPx: debug.featherPx,
    mattingEdge: options.mattingEdge,
  })

  const grain = matchMaskGrain({ source, model, mask: debug.alpha, seed: MASK_GRAIN_SEED })

  options.onMaskDebug?.({ ...debug, alpha: edge.alpha })

  return finishComposite({
    source,
    model,
    alpha: edge.alpha,
    geometric: debug.alpha,
    edgeReport: edge.report,
    grain,
    size: { width, height },
    executor: options.seamExecutor,
    onMaskReport: options.onMaskReport,
  })
}

interface PlaneStageParams extends GuideStageParams {
  featherPx: number
  masks: readonly CompositeMask[]
}

async function compositePlane(params: PlaneStageParams): Promise<Buffer> {
  const { options, source, model, area, isFullFrame, width, height, featherPx, masks } = params
  const isSimple = maskBlendingOf(options.blending) === 'simple'

  if (isSimple) {
    const edgeFeatherPx = Math.max(featherPx, finalFeatherPx(width, height))

    const alphas = await Promise.all(
      masks.map((mask) => {
        return readMaskAlpha({ png: mask.png, width, height, featherPx: edgeFeatherPx })
      }),
    )

    const geometric = unionAlpha(alphas)

    options.onMaskReport?.(simpleMaskReport('none'))

    return encode(blendPyramid({ source, model, alpha: geometric }), { width, height })
  }

  fitModelColour({ source, model, area, isFullFrame, isGuide: false })

  // A native or api full frame maps the whole model output back, so the same
  // mapping guard applies when the run asks for it.
  if (options.guard === true && isFullFrame) {
    ensureAligned({ source, model, area, width, height })
  }

  const debug = buildMaskFromArea({ source, model, area, isFullFrame })

  const edge = await resolveMaskEdgeAlpha({
    geometric: debug.alpha,
    model,
    width,
    height,
    bandPx: debug.featherPx,
    mattingEdge: options.mattingEdge,
  })

  const grain = matchMaskGrain({ source, model, mask: debug.alpha, seed: MASK_GRAIN_SEED })

  return finishComposite({
    source,
    model,
    alpha: edge.alpha,
    geometric: debug.alpha,
    edgeReport: edge.report,
    grain,
    size: { width, height },
    executor: options.seamExecutor,
    onMaskReport: options.onMaskReport,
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

  const stage = {
    options: params,
    source,
    model: layer.pixels,
    area,
    isFullFrame: layer.isFullFrame,
    width,
    height,
  }

  if (isGuide === true) {
    return compositeGuide(stage)
  }

  return compositePlane({ ...stage, featherPx, masks })
}
