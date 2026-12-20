import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { MASK_MATTING_MIN_COVERAGE, MATTING_ALPHA_THRESHOLD } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MaskCompositeReport } from '@/core/mask/composite-report'
import {
  DEFAULT_MATTING_FIT,
  DEFAULT_MATTING_KERNEL,
  DEFAULT_MATTING_NORMALIZATION,
} from '@/core/models/model-constants'
import type { BuiltinModel } from '@/core/models/model-schema'
import type { PixelBuffer } from '@/core/tools/tiling/seam'

import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { prepareMattingInput } from '../matting/engine'
import { maskAlpha } from '../matting/green'
import { isMattingMockMode } from '../matting/mock'
import { createMattingSessionExecutor } from '../matting/session'
import {
  alphaSupportBox,
  combineMattingBand,
  type CropBox,
  hasFeatherBand,
  type MaskMattingEdge,
  type MaskMattingEdgeParams,
  type MaskMattingEdgeResult,
} from './matting-edge'
import type { RgbaPixels } from './pixels'

/**
 * Models tried in order for a mask edge. The first installed one runs.
 */
const MATTING_EDGE_MODEL_IDS = ['birefnet-lite', 'u2net'] as const

async function installedMattingModel(): Promise<BuiltinModel | null> {
  for (const id of MATTING_EDGE_MODEL_IDS) {
    const model = findBuiltinModel(id)

    if (!isNil(model) && (await isModelInstalled(model))) {
      return model
    }
  }

  return null
}

interface CropRectParams {
  box: CropBox
  width: number
  height: number
  marginPx: number
}

function cropRect(params: CropRectParams): CropBox {
  const { box, width, height, marginPx } = params
  const margin = Math.max(1, Math.round(marginPx))
  const left = clamp(box.left - margin, 0, width - 1)
  const top = clamp(box.top - margin, 0, height - 1)
  const right = clamp(box.left + box.width + margin, left + 1, width)
  const bottom = clamp(box.top + box.height + margin, top + 1, height)

  return { left, top, width: right - left, height: bottom - top }
}

interface CropRgbParams {
  pixels: RgbaPixels
  rect: CropBox
}

/**
 * RGB pixels of the edited content inside the crop, as matting input.
 */
function cropRgb(params: CropRgbParams): PixelBuffer {
  const { pixels, rect } = params
  const data = new Uint8ClampedArray(rect.width * rect.height * 3)

  for (let y = 0; y < rect.height; y += 1) {
    for (let x = 0; x < rect.width; x += 1) {
      const source = ((rect.top + y) * pixels.width + rect.left + x) * 4
      const target = (y * rect.width + x) * 3

      data[target] = pixels.data[source] ?? 0
      data[target + 1] = pixels.data[source + 1] ?? 0
      data[target + 2] = pixels.data[source + 2] ?? 0
    }
  }

  return { width: rect.width, height: rect.height, channels: 3, data }
}

/**
 * Runs the installed matting model on the edited content crop and maps the
 * alpha back to output pixels. Throws when no model is installed or the
 * worker fails, so the composite keeps the geometric feather.
 */
export const runMaskMattingEdge: MaskMattingEdge = async (
  params: MaskMattingEdgeParams,
): Promise<MaskMattingEdgeResult> => {
  const { pixels, box, bandPx } = params

  if (isMattingMockMode()) {
    throw new Error('matting is mocked')
  }

  if (box.width <= 0 || box.height <= 0) {
    throw new Error('the composite has no mask edge to mat')
  }

  const model = await installedMattingModel()

  if (isNil(model)) {
    throw new Error('no matting model installed')
  }

  const modelPath = await findModelFilePath({ model, suffix: '.onnx' })

  const executor = createMattingSessionExecutor({
    modelPath,
    normalization: model.mattingNormalization ?? DEFAULT_MATTING_NORMALIZATION,
    fit: model.mattingFit ?? DEFAULT_MATTING_FIT,
    kernel: model.mattingKernel ?? DEFAULT_MATTING_KERNEL,
  })

  const rect = cropRect({
    box,
    width: pixels.width,
    height: pixels.height,
    marginPx: bandPx,
  })

  const crop = cropRgb({ pixels, rect })
  const modelInfo = await executor.modelInfo()
  const input = await prepareMattingInput({ buffer: crop, model: modelInfo })
  const mask = await executor.runMask(input.buffer)

  const resized = await maskAlpha({
    original: crop,
    model: modelInfo,
    mask,
    content: input.content,
  })

  const alpha = new Float32Array(pixels.width * pixels.height)

  for (let y = 0; y < rect.height; y += 1) {
    const from = y * rect.width
    const to = (rect.top + y) * pixels.width + rect.left

    alpha.set(resized.subarray(from, from + rect.width), to)
  }

  return { alpha, modelId: model.id }
}

interface ResolveMaskEdgeAlphaParams {
  geometric: Uint8Array
  model: RgbaPixels
  width: number
  height: number
  bandPx: number
  mattingEdge?: MaskMattingEdge
}

export interface ResolvedMaskEdge {
  alpha: Uint8Array
  report: MaskCompositeReport
}

interface MattingCoverageParams {
  matting: Float32Array
  geometric: Uint8Array
}

function foregroundCoverage(params: MattingCoverageParams): number {
  const { matting, geometric } = params
  let total = 0
  let covered = 0

  for (const [index, element] of geometric.entries()) {
    if ((element ?? 0) === 0) {
      continue
    }

    total += 1

    if ((matting[index] ?? 0) >= MATTING_ALPHA_THRESHOLD) {
      covered += 1
    }
  }

  if (total === 0) {
    return 0
  }

  return covered / total
}

/**
 * Runs the injected or installed matting model inside the feather band. A
 * warm background with no foreground subject keeps the difference band and
 * reports it, so matting only owns foreground edges. A missing model or a
 * failed worker keeps the geometric feather and reports why, so the
 * composite always returns an image.
 */
export async function resolveMaskEdgeAlpha(
  params: ResolveMaskEdgeAlphaParams,
): Promise<ResolvedMaskEdge> {
  const { geometric, model, width, height, bandPx, mattingEdge } = params
  const runner = mattingEdge ?? runMaskMattingEdge

  try {
    if (!hasFeatherBand({ alpha: geometric, width, height })) {
      throw new Error('the composite has no feather band')
    }

    const box = alphaSupportBox({ alpha: geometric, width, height })
    const result = await runner({ pixels: model, box, bandPx })

    if (result.alpha.length !== geometric.length) {
      throw new Error('matting returned an empty alpha')
    }

    if (foregroundCoverage({ matting: result.alpha, geometric }) < MASK_MATTING_MIN_COVERAGE) {
      return {
        alpha: geometric,
        report: { edge: 'difference' },
      }
    }

    return {
      alpha: combineMattingBand({ geometric, matting: result.alpha, width, height }),
      report: { edge: 'matting', edgeModel: result.modelId },
    }
  } catch (error) {
    return {
      alpha: geometric,
      report: { edge: 'feather', edgeFallback: messageOf(error, 'matting failed') },
    }
  }
}
