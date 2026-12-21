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
import { deltaE76, type Lab, rgbToLab } from './color-lab'
import type { RgbaPixels } from './pixels'

const RING_REPAIR_MODEL_ID = 'lama-fp32'

export interface MaskRingParams {
  mask: Uint8Array
  width: number
  height: number
  ringPx: number
}

interface MaskRingFeatherParams {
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

interface GradientParams {
  pixels: RgbaPixels
  ring: Uint8Array
  width: number
  height: number
}

interface GradientSum {
  total: number
  count: number
}

interface AddPairParams {
  sum: GradientSum
  ring: Uint8Array
  labAt: (index: number) => Lab
  index: number
  neighbor: number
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

  const isInside = (index: number): boolean => {
    return (mask[index] ?? 0) > 0
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const isPixelInside = isInside(index)

      if (x + 1 < width && isInside(index + 1) !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x: x + 1, y, ringPx })
      }

      if (y + 1 < height && isInside(index + width) !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x, y: y + 1, ringPx })
      }
    }
  }

  return out
}

/**
 * Feathered alpha for the repaired ring, zero outside the ring so pixels
 * past it stay unchanged.
 */
function seamFeatherAlpha(params: MaskRingFeatherParams): Uint8Array {
  const { ring, width, height, featherPx } = params
  const alpha = featherMask({ mask: ring, width, height, px: featherPx })

  for (let index = 0; index < alpha.length; index += 1) {
    if ((ring[index] ?? 0) === 0) {
      alpha[index] = 0
    }
  }

  return alpha
}

function labReader(params: GradientParams): (index: number) => Lab {
  const { pixels } = params
  const cache = new Map<number, Lab>()

  return (index: number): Lab => {
    const cached = cache.get(index)

    if (!isNil(cached)) {
      return cached
    }

    const offset = index * 4

    const lab = rgbToLab([
      pixels.data[offset] ?? 0,
      pixels.data[offset + 1] ?? 0,
      pixels.data[offset + 2] ?? 0,
    ])

    cache.set(index, lab)

    return lab
  }
}

function addPair(params: AddPairParams): void {
  const { sum, ring, labAt, index, neighbor } = params

  if ((ring[index] ?? 0) === 0 && (ring[neighbor] ?? 0) === 0) {
    return
  }

  sum.total += deltaE76(labAt(index), labAt(neighbor))
  sum.count += 1
}

function meanRingGradient(params: GradientParams): number {
  const { ring, width, height } = params
  const labAt = labReader(params)
  const sum: GradientSum = { total: 0, count: 0 }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if (x + 1 < width) {
        addPair({ sum, ring, labAt, index, neighbor: index + 1 })
      }

      if (y + 1 < height) {
        addPair({ sum, ring, labAt, index, neighbor: index + width })
      }
    }
  }

  if (sum.count === 0) {
    return 0
  }

  return sum.total / sum.count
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
    const alpha = seamFeatherAlpha({ ring, width, height, featherPx: MASK_RING_REPAIR.featherPx })

    const pixels = await cleanUpPixels({
      source: { data: composite.data, width, height },
      mask: ring,
      executor: cleanUp,
      alpha,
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
