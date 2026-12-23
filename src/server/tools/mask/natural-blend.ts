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
import { applyNaturalDof, type NaturalDofResult } from './dof'
import { type LightPlan, planLightSpill, renderLight } from './light-spill'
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

interface OldCompositeParams {
  source: RgbaPixels
  toneModel: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  dof: NaturalDofResult
}

function blendOldComposite(params: OldCompositeParams): Buffer {
  const { source, toneModel, alpha, width, height, bandPx, dof } = params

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

  const base = blendPyramid({ source, model: toneModel, alpha })

  return mixMaskBorderSeam({
    source,
    model: toneModel,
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

  let plan: LightPlan | null = null

  if (!isNil(area)) {
    plan = planLightSpill({
      source,
      model: dof.model,
      area,
      alpha,
      width,
      height,
      marginPx,
      bandPx,
    })
  }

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

  let lit: Buffer
  let light: MaskLightState | undefined

  if (!isNil(plan) && plan.state === 'spread') {
    lit = renderLight({
      source,
      model: dof.model,
      field: plan.field,
      grid: plan.grid,
      width,
      height,
    })

    light = 'spread'
  } else {
    lit = blendOldComposite({
      source,
      toneModel: tone.model,
      alpha,
      width,
      height,
      bandPx,
      dof,
    })

    if (!isNil(area)) {
      light = 'unchanged'
    }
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
