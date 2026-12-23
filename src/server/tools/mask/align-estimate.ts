import 'server-only'

import {
  ALIGN_MIN_CORRELATION,
  IDENTITY_ALIGNMENT,
  isNearIdentityAlignment,
  type ModelAlignment,
} from './align-config'
import {
  buildGrayPlane,
  centerSamples,
  collectSamples,
  type GrayPlane,
  sampleBilinear,
  type Samples,
} from './align-plane'
import { alignmentOf, searchBestAlignment } from './align-search'
import type { RgbaPixels } from './pixels'

export interface ModelAlignParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  width: number
  height: number
}

interface RoundedAlignmentParams {
  alignment: ModelAlignment
}

function roundedAlignment(params: RoundedAlignmentParams): ModelAlignment {
  const { alignment } = params

  return {
    shiftX: Math.round(alignment.shiftX * 1000) / 1000,
    shiftY: Math.round(alignment.shiftY * 1000) / 1000,
    scale: Math.round(alignment.scale * 1000) / 1000,
  }
}

interface ModelVarianceParams {
  modelPlane: GrayPlane
  samples: Samples
}

const MIN_VARIANCE = 1e-4

function modelVarianceAtIdentity(params: ModelVarianceParams): number {
  const { modelPlane, samples } = params
  const count = samples.x.length
  let sum = 0
  let sumSquared = 0

  for (let index = 0; index < count; index += 1) {
    const value = sampleBilinear({
      plane: modelPlane,
      x: samples.x[index] ?? 0,
      y: samples.y[index] ?? 0,
    })

    sum += value
    sumSquared += value * value
  }

  return (sumSquared - (sum * sum) / count) / count
}

export function estimateModelAlignment(params: ModelAlignParams): ModelAlignment {
  const { source, model, area, width, height } = params

  if (width <= 0 || height <= 0) {
    return IDENTITY_ALIGNMENT
  }

  const sourcePlane = buildGrayPlane({ image: source, mask: area, width, height })
  const modelPlane = buildGrayPlane({ image: model, mask: null, width, height })
  const samples = collectSamples({ sourcePlane, modelPlane })

  if (samples.source.length < 32) {
    return IDENTITY_ALIGNMENT
  }

  const { centered, variance } = centerSamples(samples.source)

  if (variance / samples.source.length < MIN_VARIANCE) {
    return IDENTITY_ALIGNMENT
  }

  const modelVariance = modelVarianceAtIdentity({ modelPlane, samples })

  if (modelVariance < MIN_VARIANCE) {
    return IDENTITY_ALIGNMENT
  }

  const best = searchBestAlignment({
    sourcePlane,
    modelPlane,
    samples,
    centered,
    variance,
    width,
    height,
  })

  if (best.correlation < ALIGN_MIN_CORRELATION) {
    return IDENTITY_ALIGNMENT
  }

  const alignment = roundedAlignment({ alignment: alignmentOf(best) })

  if (isNearIdentityAlignment(alignment)) {
    return IDENTITY_ALIGNMENT
  }

  return alignment
}
