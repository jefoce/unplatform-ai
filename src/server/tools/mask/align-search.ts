import 'server-only'

import {
  ALIGN_MAX_SCALE_DELTA,
  ALIGN_MAX_SHIFT_PX,
  IDENTITY_ALIGNMENT,
  type ModelAlignment,
} from './align-config'
import { type GrayPlane, type Samples } from './align-plane'

export interface SearchParams {
  sourcePlane: GrayPlane
  modelPlane: GrayPlane
  samples: Samples
  centered: Float64Array
  variance: number
  width: number
  height: number
}

export interface CandidateCoords {
  shiftX: number
  shiftY: number
  scale: number
}

export interface Candidate extends CandidateCoords {
  correlation: number
}

interface EvaluationContext {
  modelPlane: GrayPlane
  centeredSource: Float64Array
  sourceVariance: number
  sampleX: Float64Array
  sampleY: Float64Array
  rx: number
  ry: number
  centerX: number
  centerY: number
}

interface CandidateEvaluateParams {
  context: EvaluationContext
  coords: CandidateCoords
}

interface BetterParams {
  best: Candidate
  coords: CandidateCoords
  correlation: number
}

interface RangeParams {
  start: number
  step: number
  count: number
}

interface CenteredRangeParams {
  center: number
  step: number
  count: number
}

interface GridParams {
  context: EvaluationContext
  best: Candidate
  scales: number[]
  shiftsX: number[]
  shiftsY: number[]
}

function makeContext(params: SearchParams): EvaluationContext {
  const { sourcePlane, modelPlane, samples, centered, variance, width, height } = params

  return {
    modelPlane,
    centeredSource: centered,
    sourceVariance: variance,
    sampleX: samples.x,
    sampleY: samples.y,
    rx: sourcePlane.width / width,
    ry: sourcePlane.height / height,
    centerX: (sourcePlane.width - 1) / 2,
    centerY: (sourcePlane.height - 1) / 2,
  }
}

function evaluateCandidate(params: CandidateEvaluateParams): number {
  const { context, coords } = params

  const { modelPlane, centeredSource, sourceVariance, sampleX, sampleY, rx, ry, centerX, centerY } =
    context

  const count = centeredSource.length
  const dx = coords.shiftX * rx
  const dy = coords.shiftY * ry
  const gray = modelPlane.gray
  const planeWidth = modelPlane.width
  const maxX = planeWidth - 1
  const maxY = modelPlane.height - 1
  let sumModel = 0
  let sumModelSquared = 0
  let sumCross = 0

  for (let index = 0; index < count; index += 1) {
    const qx = Math.min(
      Math.max(centerX + coords.scale * (Number(sampleX[index]) - centerX) + dx, 0),
      maxX,
    )

    const qy = Math.min(
      Math.max(centerY + coords.scale * (Number(sampleY[index]) - centerY) + dy, 0),
      maxY,
    )

    const x0 = Math.floor(qx)
    const y0 = Math.floor(qy)
    const x1 = Math.min(x0 + 1, maxX)
    const y1 = Math.min(y0 + 1, maxY)
    const fx = qx - x0
    const fy = qy - y0
    const row0 = y0 * planeWidth
    const row1 = y1 * planeWidth
    const a = Number(gray[row0 + x0])
    const b = Number(gray[row0 + x1])
    const c = Number(gray[row1 + x0])
    const d = Number(gray[row1 + x1])
    const modelLuma = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    sumModel += modelLuma
    sumModelSquared += modelLuma * modelLuma
    sumCross += Number(centeredSource[index]) * modelLuma
  }

  const modelVariance = sumModelSquared - (sumModel * sumModel) / count

  if (modelVariance <= 1e-9 || sourceVariance <= 1e-9) {
    return 0
  }

  return sumCross / Math.sqrt(sourceVariance * modelVariance)
}

function betterCandidate(params: BetterParams): Candidate {
  const { best, coords, correlation } = params

  if (correlation > best.correlation) {
    return { ...coords, correlation }
  }

  return best
}

function rangeValues(params: RangeParams): number[] {
  const { start, step, count } = params
  const values: number[] = []

  for (let index = 0; index < count; index += 1) {
    values.push(start + index * step)
  }

  return values
}

function centeredRange(params: CenteredRangeParams): number[] {
  const { center, step, count } = params
  const start = center - (step * (count - 1)) / 2

  return rangeValues({ start, step, count })
}

function boundedScaleValues(params: CenteredRangeParams): number[] {
  const minScale = 1 - ALIGN_MAX_SCALE_DELTA
  const maxScale = 1 + ALIGN_MAX_SCALE_DELTA

  return centeredRange(params).filter((scale) => {
    return scale >= minScale && scale <= maxScale
  })
}

function boundedShiftValues(params: CenteredRangeParams): number[] {
  return centeredRange(params).filter((shift) => {
    return Math.abs(shift) <= ALIGN_MAX_SHIFT_PX
  })
}

function searchGrid(params: GridParams): Candidate {
  const { context, best: initial, scales, shiftsX, shiftsY } = params
  let best = initial

  for (const scale of scales) {
    for (const shiftX of shiftsX) {
      for (const shiftY of shiftsY) {
        const coords: CandidateCoords = { shiftX, shiftY, scale }
        const correlation = evaluateCandidate({ context, coords })

        best = betterCandidate({ best, coords, correlation })
      }
    }
  }

  return best
}

export function searchBestAlignment(params: SearchParams): Candidate {
  const context = makeContext(params)

  const identity: CandidateCoords = {
    shiftX: IDENTITY_ALIGNMENT.shiftX,
    shiftY: IDENTITY_ALIGNMENT.shiftY,
    scale: IDENTITY_ALIGNMENT.scale,
  }

  const initial: Candidate = {
    ...identity,
    correlation: evaluateCandidate({ context, coords: identity }),
  }

  const coarse = searchGrid({
    context,
    best: initial,
    scales: boundedScaleValues({ center: 1, step: 0.02, count: 3 }),
    shiftsX: boundedShiftValues({ center: 0, step: 2, count: 5 }),
    shiftsY: boundedShiftValues({ center: 0, step: 2, count: 5 }),
  })

  const middle = searchGrid({
    context,
    best: coarse,
    scales: boundedScaleValues({ center: coarse.scale, step: 0.005, count: 7 }),
    shiftsX: boundedShiftValues({ center: coarse.shiftX, step: 0.5, count: 7 }),
    shiftsY: boundedShiftValues({ center: coarse.shiftY, step: 0.5, count: 7 }),
  })

  const fine = searchGrid({
    context,
    best: middle,
    scales: boundedScaleValues({ center: middle.scale, step: 0.002, count: 5 }),
    shiftsX: boundedShiftValues({ center: middle.shiftX, step: 0.1, count: 9 }),
    shiftsY: boundedShiftValues({ center: middle.shiftY, step: 0.1, count: 9 }),
  })

  return searchGrid({
    context,
    best: fine,
    scales: [fine.scale],
    shiftsX: boundedShiftValues({ center: fine.shiftX, step: 0.04, count: 5 }),
    shiftsY: boundedShiftValues({ center: fine.shiftY, step: 0.04, count: 5 }),
  })
}

export function alignmentOf(candidate: Candidate): ModelAlignment {
  return { shiftX: candidate.shiftX, shiftY: candidate.shiftY, scale: candidate.scale }
}
