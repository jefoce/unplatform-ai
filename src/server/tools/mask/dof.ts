import 'server-only'

import { isNil, isUndefined } from 'lodash-es'

import type { MaskCompositeDof, MaskDofDepthState } from '@/core/mask/composite-report'

import { loadMaskDepth } from '../depth/mask-depth'
import { type BandWidthField, buildBandWidthField } from './band-width'
import { blurModelToMatch } from './blur-match'
import { alphaSupportBox, maskBorderDistances, type SupportBox } from './border-distance'
import { buildDepthGuard, type DepthGuardField, type MaskDepthMap } from './depth-guard'
import type { RgbaPixels } from './pixels'
import { measureSharpness } from './sharpness'

export interface NaturalDofParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  marginPx: number
  depth?: MaskDepthMap | null
}

export interface NaturalDofResult {
  model: RgbaPixels
  bandField: BandWidthField | null
  box: SupportBox | null
  distances: Float64Array | null
  report: MaskCompositeDof
}

interface ResolveDepthParams {
  source: RgbaPixels
  depth?: MaskDepthMap | null
}

interface ResolvedDepth {
  depth: MaskDepthMap | null
  state: MaskDofDepthState
}

async function resolveDepth(params: ResolveDepthParams): Promise<ResolvedDepth> {
  const { source, depth } = params

  if (!isUndefined(depth)) {
    if (isNil(depth)) {
      return { depth: null, state: 'skipped' }
    }

    return { depth, state: 'guarded' }
  }

  const loaded = await loadMaskDepth({
    data: source.data,
    width: source.width,
    height: source.height,
  })

  return { depth: loaded.depth, state: loaded.state }
}

/**
 * Defocus steps of the Natural border path: measure local sharpness, blur the
 * model where the source is softer, widen the band and gate it by depth.
 */
export async function applyNaturalDof(params: NaturalDofParams): Promise<NaturalDofResult> {
  const { source, model, alpha, width, height, bandPx, marginPx } = params
  const resolved = await resolveDepth({ source, depth: params.depth })
  const box = alphaSupportBox({ alpha, width, height })

  if (isNil(box)) {
    return {
      model,
      bandField: null,
      box: null,
      distances: null,
      report: {
        blurPx: 0,
        blurTiles: 0,
        bandBasePx: bandPx,
        bandMaxPx: bandPx,
        depth: resolved.state,
      },
    }
  }

  const sharpness = measureSharpness({ source, model, box })
  const distances = maskBorderDistances({ alpha, width, height, box })
  let depthGuard: DepthGuardField | null = null

  if (!isNil(resolved.depth)) {
    depthGuard = buildDepthGuard({ alpha, width, height, box, depth: resolved.depth })
  }

  const bandField = buildBandWidthField({
    sharpness,
    basePx: bandPx,
    marginPx,
    distances,
    depthGuard,
  })

  const blurred = blurModelToMatch({
    model,
    alpha,
    sharpness,
    bandField,
    distances,
  })

  return {
    model: blurred.model,
    bandField,
    box,
    distances,
    report: {
      blurPx: blurred.blurPx,
      blurTiles: blurred.blurTiles,
      bandBasePx: bandPx,
      bandMaxPx: bandField.maxPx,
      depth: resolved.state,
    },
  }
}
