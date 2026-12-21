import 'server-only'

import type { MaskCompositeDof, MaskToneState } from '@/core/mask/composite-report'

import type { MaskDepthMap } from './depth-guard'
import { applyNaturalDof } from './dof'
import type { RgbaPixels } from './pixels'
import { blendPyramid } from './pyramid-blend'
import { mixMaskBorderSeam, structureSeamWeights } from './seam-cut'
import { matchBandTone } from './tone-match'

export interface NaturalBlendParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  marginPx: number
  depth?: MaskDepthMap | null
}

export interface NaturalBlendResult {
  mixed: Buffer
  dof: MaskCompositeDof
  tone: MaskToneState
}

/**
 * Runs the Natural pipeline after alignment: defocus blur and adaptive band,
 * structure seam weights, low-frequency band tone match, then the blend.
 */
export async function blendNatural(params: NaturalBlendParams): Promise<NaturalBlendResult> {
  const { source, model, alpha, width, height, bandPx, marginPx, depth } = params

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

  return { mixed, dof: dof.report, tone: tone.tone }
}
