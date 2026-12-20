import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_SEAM } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MaskSeamState } from '@/core/mask/composite-report'

import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { type CleanUpExecutor, cleanUpPixels } from '../clean-up/engine'
import { createCleanUpExecutor } from '../clean-up/session'
import type { RgbaPixels } from './pixels'
import { measureSeam } from './seam-metric'
import { seamFeatherAlpha, seamRingMask } from './seam-ring'

const SEAM_REPAIR_MODEL_ID = 'lama-fp32'

export interface MaskSeamRepairParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
  executor?: CleanUpExecutor
}

export interface MaskSeamRepairResult {
  pixels: Buffer
  seam: MaskSeamState
  seamReason?: string
  metric: number
}

/**
 * The installed LaMa executor, or a thrown error when no model is present.
 */
async function installedSeamExecutor(): Promise<CleanUpExecutor> {
  const model = findBuiltinModel(SEAM_REPAIR_MODEL_ID)

  if (isNil(model) || !(await isModelInstalled(model))) {
    throw new Error('no clean-up model installed')
  }

  const modelPath = await findModelFilePath({ model, suffix: '.onnx' })

  return createCleanUpExecutor({ modelPath, kind: 'lama' })
}

/**
 * Repairs a visible seam with Clean up (LaMa) on a thin ring along the mask
 * edge and leaves the blend untouched when the seam is clear or repair fails.
 */
export async function repairMaskSeam(params: MaskSeamRepairParams): Promise<MaskSeamRepairResult> {
  const { composite, source, mask, executor } = params
  const { width, height } = composite
  const metric = measureSeam({ composite, source, mask, ringPx: MASK_SEAM.ring })

  if (metric <= MASK_SEAM.deltaE) {
    return { pixels: composite.data, seam: 'clear', metric }
  }

  const ring = seamRingMask({ mask, width, height, ringPx: MASK_SEAM.ring })

  if (
    !ring.some((value) => {
      return value > 0
    })
  ) {
    return { pixels: composite.data, seam: 'skipped', seamReason: 'no mask edge', metric }
  }

  try {
    const cleanUp = executor ?? (await installedSeamExecutor())
    const alpha = seamFeatherAlpha({ ring, width, height, featherPx: MASK_SEAM.feather })

    const pixels = await cleanUpPixels({
      source: { data: composite.data, width, height },
      mask: ring,
      executor: cleanUp,
      alpha,
    })

    return { pixels, seam: 'repaired', metric }
  } catch (error) {
    return {
      pixels: composite.data,
      seam: 'skipped',
      seamReason: messageOf(error, 'seam repair failed'),
      metric,
    }
  }
}
