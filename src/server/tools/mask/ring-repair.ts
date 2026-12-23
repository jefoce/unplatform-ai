import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_RING_REPAIR } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MaskCompositeRepair } from '@/core/mask/composite-report'
import { featherMask } from '@/core/tools/mask/mask-ops'

import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { type CleanUpExecutor, cleanUpPixels } from '../clean-up/engine'
import { createCleanUpExecutor } from '../clean-up/session'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'
import { byteAt } from './read-at'
import { meanRingGradient } from './ring-gradient'

const readByte = byteAt

const RING_REPAIR_MODEL_ID = 'lama-fp32'

export interface MaskRingParams {
  mask: Uint8Array
  width: number
  height: number
  ringPx: number
}

export interface MaskRingFeatherParams {
  ring: Uint8Array
  width: number
  height: number
  featherPx: number
}

interface MarkWindowParams {
  out: Uint8Array
  width: number
  height: number
  x: number
  y: number
  ringPx: number
}

export interface MaskSeamMetricParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
  ringPx: number
}

export interface MaskRingRepairParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
  executor?: CleanUpExecutor
}

export interface MaskRingRepairResult {
  pixels: Buffer
  repair: MaskCompositeRepair | undefined
  metric: number
}

function markWindow(params: MarkWindowParams): void {
  const { out, width, height, x, y, ringPx } = params
  const radius = Math.max(0, ringPx - 1)
  const left = Math.max(0, x - radius)
  const right = Math.min(width - 1, x + radius)
  const top = Math.max(0, y - radius)
  const bottom = Math.min(height - 1, y + radius)

  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) {
      out[row * width + column] = 255
    }
  }
}

/**
 * Hard mask of the pixels within `ringPx` of the mask edge, on both sides.
 * Empty when the mask has no edge inside the image.
 */
export function seamRingMask(params: MaskRingParams): Uint8Array {
  const { mask, width, height, ringPx } = params
  const out = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      const index = row + x
      const isPixelInside = readByte(mask, index) > 0

      if (x + 1 < width && readByte(mask, index + 1) > 0 !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x: x + 1, y, ringPx })
      }

      if (y + 1 < height && readByte(mask, index + width) > 0 !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x, y: y + 1, ringPx })
      }
    }
  }

  return out
}

interface SeamFeather {
  mask: Uint8Array
  alpha: Uint8Array
}

function seamFeather(params: MaskRingFeatherParams): SeamFeather {
  const { ring, width, height, featherPx } = params
  const mask = dilateMask({ mask: ring, width, height, radius: featherPx })
  const alpha = featherMask({ mask: ring, width, height, px: featherPx })

  for (let index = 0; index < alpha.length; index += 1) {
    if (readByte(mask, index) === 0) {
      alpha[index] = 0
    }
  }

  return { mask, alpha }
}

/**
 * Feathered alpha for the repaired ring, faded across its feather halo.
 */
export function seamFeatherAlpha(params: MaskRingFeatherParams): Uint8Array {
  return seamFeather(params).alpha
}

/**
 * Mean Lab gradient in the edge ring of the composite minus the same
 * gradient in the source. Content edges and texture cancel, a leftover seam
 * does not.
 */
export function measureMaskSeam(params: MaskSeamMetricParams): number {
  const { composite, source, mask, ringPx } = params
  const { width, height } = composite
  const ring = seamRingMask({ mask, width, height, ringPx })
  const compositeGradient = meanRingGradient({ pixels: composite, ring, width, height })
  const sourceGradient = meanRingGradient({ pixels: source, ring, width, height })

  return Math.max(0, compositeGradient - sourceGradient)
}

function hasRingPixels(ring: Uint8Array): boolean {
  for (const value of ring) {
    if (value > 0) {
      return true
    }
  }

  return false
}

async function installedRingExecutor(): Promise<CleanUpExecutor | null> {
  const model = findBuiltinModel(RING_REPAIR_MODEL_ID)

  if (isNil(model) || !(await isModelInstalled(model))) {
    return null
  }

  const modelPath = await findModelFilePath({ model, suffix: '.onnx' })

  return createCleanUpExecutor({ modelPath, kind: 'lama' })
}

/**
 * Repairs a visible Natural seam with Clean up (LaMa) on a thin ring along
 * the mask edge and leaves the blend untouched when the seam is clear,
 * the model is missing or repair fails.
 */
export async function repairMaskSeam(params: MaskRingRepairParams): Promise<MaskRingRepairResult> {
  const { composite, source, mask, executor } = params
  const { width, height } = composite
  const metric = measureMaskSeam({ composite, source, mask, ringPx: MASK_RING_REPAIR.ringPx })

  if (metric <= MASK_RING_REPAIR.threshold) {
    return { pixels: composite.data, repair: undefined, metric }
  }

  const ring = seamRingMask({ mask, width, height, ringPx: MASK_RING_REPAIR.ringPx })

  if (!hasRingPixels(ring)) {
    return { pixels: composite.data, repair: { state: 'skipped', reason: 'no mask edge' }, metric }
  }

  let cleanUp: CleanUpExecutor
  let shouldCloseExecutor = false

  if (isNil(executor)) {
    let installed: CleanUpExecutor | null

    try {
      installed = await installedRingExecutor()
    } catch (error) {
      return {
        pixels: composite.data,
        repair: { state: 'skipped', reason: messageOf(error, 'seam repair failed') },
        metric,
      }
    }

    if (isNil(installed)) {
      return { pixels: composite.data, repair: { state: 'skipped', reason: 'no model' }, metric }
    }

    cleanUp = installed
    shouldCloseExecutor = true
  } else {
    cleanUp = executor
  }

  try {
    const feather = seamFeather({
      ring,
      width,
      height,
      featherPx: MASK_RING_REPAIR.featherPx,
    })

    const pixels = await cleanUpPixels({
      source: { data: composite.data, width, height },
      mask: feather.mask,
      executor: cleanUp,
      alpha: feather.alpha,
    })

    return { pixels, repair: { state: 'lama' }, metric }
  } catch (error) {
    return {
      pixels: composite.data,
      repair: { state: 'skipped', reason: messageOf(error, 'seam repair failed') },
      metric,
    }
  } finally {
    if (shouldCloseExecutor) {
      await cleanUp.close?.()
    }
  }
}
