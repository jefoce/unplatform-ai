import 'server-only'

import { isNil } from 'lodash-es'

import type {
  MaskCompositeDof,
  MaskCompositeRepair,
  MaskLightState,
  MaskToneState,
} from '@/core/mask/composite-report'

import type { CleanUpExecutor } from '../clean-up/engine'
import type { MaskDepthMap } from './depth-guard'
import { applyNaturalDof } from './dof'
import { spreadLight } from './light-spill'
import type { RgbaPixels } from './pixels'
import { blendPyramid } from './pyramid-blend'
import { repairMaskSeam } from './ring-repair'
import { mixMaskBorderSeam, structureSeamWeights } from './seam-cut'
import { matchBandTone } from './tone-match'

export interface NaturalBlendParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  area?: Uint8Array
  width: number
  height: number
  bandPx: number
  marginPx: number
  depth?: MaskDepthMap | null
  ringRepairExecutor?: CleanUpExecutor
}

export interface NaturalBlendResult {
  mixed: Buffer
  dof: MaskCompositeDof
  tone: MaskToneState
  light?: MaskLightState
  repair: MaskCompositeRepair | undefined
}

/**
 * Runs the Natural pipeline after alignment: defocus blur and adaptive band,
 * structure seam weights, low-frequency band tone match, the blend and
 * the last-resort ring repair.
 */
export async function blendNatural(params: NaturalBlendParams): Promise<NaturalBlendResult> {
  const { source, model, alpha, area, width, height, bandPx, marginPx, depth } = params

  const dof = await applyNaturalDof({
    source,
    model,
    alpha,
    width,
    height,
    bandPx,
    marginPx,
    depth,
  })

  const seam = structureSeamWeights({
    source,
    model: dof.model,
    alpha,
    width,
    height,
    bandPx,
    bandField: dof.bandField,
    box: dof.box,
    distances: dof.distances,
  })

  const tone = matchBandTone({
    source,
    model: dof.model,
    alpha,
    width,
    height,
    bandPx,
    bandField: dof.bandField,
    box: dof.box,
    distances: dof.distances,
  })

  const base = blendPyramid({ source, model: tone.model, alpha })

  const mixed = mixMaskBorderSeam({
    source,
    model: tone.model,
    base,
    alpha,
    width,
    height,
    bandPx,
    bandField: dof.bandField,
    box: dof.box,
    distances: dof.distances,
    seam,
  })

  let lit = mixed
  let light: MaskLightState | undefined

  if (!isNil(area)) {
    const spread = spreadLight({
      source,
      model: dof.model,
      base: mixed,
      area,
      alpha,
      width,
      height,
      marginPx,
      bandPx,
    })

    lit = spread.pixels
    light = spread.state
  }

  const repair = await repairMaskSeam({
    composite: { data: lit, width, height },
    source,
    mask: alpha,
    executor: params.ringRepairExecutor,
  })

  return {
    mixed: repair.pixels,
    dof: dof.report,
    tone: tone.tone,
    light,
    repair: repair.repair,
  }
}
