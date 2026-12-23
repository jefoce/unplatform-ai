import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_LIGHT } from '@/core/constants'

import type { WeightFields } from './light-fields'
import { boxSum, type ChannelTracks, type LightGrid, type SampledCells } from './light-grid'
import {
  computeMoments,
  type CrossMoments,
  type MeanField,
  type SourceCovariance,
} from './light-moments'
import { byteAt, distanceAt, floatAt } from './read-at'

export interface ChannelCoefs {
  x: Float32Array
  y: Float32Array
  z: Float32Array
  bias: Float32Array
}

export type CoefGroups = [ChannelCoefs, ChannelCoefs, ChannelCoefs]

interface ChannelCoefParams {
  sourceMean: ChannelTracks
  covariance: SourceCovariance
  normalization: Float32Array
  deltaMean: Float32Array
  cross: ChannelTracks
  size: number
}

interface BuildCoefParams {
  sourceMean: ChannelTracks
  deltaMean: ChannelTracks
  covariance: SourceCovariance
  cross: CrossMoments
  normalization: Float32Array
  size: number
}

interface BuildFieldParams {
  coefs: CoefGroups
  normalization: Float32Array
  width: number
  height: number
  radius: number
  size: number
}

interface FitFieldParams {
  sampled: SampledCells
  weights: WeightFields
  grid: LightGrid
  radius: number
  size: number
}

export interface LevelParams {
  field: Float32Array
  sampled: SampledCells
  sourceTracks: ChannelTracks
  weights: Float32Array
  outsideDistance: Float64Array
  marginQ: number
  reachQ: number
  size: number
}

interface LevelAtParams {
  field: Float32Array
  index: number
  sampled: SampledCells
  sourceTracks: ChannelTracks
  weights: Float32Array
  outsideDistance: Float64Array
  marginQ: number
  reachQ: number
}

function buildChannelCoefs(params: ChannelCoefParams): ChannelCoefs {
  const { sourceMean, covariance, normalization, deltaMean, cross, size } = params
  const [meanRed, meanGreen, meanBlue] = sourceMean
  const [crossRed, crossGreen, crossBlue] = cross
  const x = new Float32Array(size)
  const y = new Float32Array(size)
  const z = new Float32Array(size)
  const bias = new Float32Array(size)

  for (let i = 0; i < size; i += 1) {
    const m0 = floatAt(meanRed, i)
    const m1 = floatAt(meanGreen, i)
    const m2 = floatAt(meanBlue, i)
    const a = floatAt(covariance.rr, i) - m0 * m0 + MASK_LIGHT.eps
    const b = floatAt(covariance.rg, i) - m0 * m1
    const c = floatAt(covariance.rb, i) - m0 * m2
    const d = floatAt(covariance.gg, i) - m1 * m1 + MASK_LIGHT.eps
    const e = floatAt(covariance.gb, i) - m1 * m2
    const f = floatAt(covariance.bb, i) - m2 * m2 + MASK_LIGHT.eps
    const detA = d * f - e * e
    const detB = c * e - b * f
    const detC = b * e - c * d
    const det = a * detA + b * detB + c * detC
    const minorE = a * f - c * c
    const minorF = b * c - a * e
    const minorH = a * d - b * b
    const md = floatAt(deltaMean, i)
    const p0 = floatAt(crossRed, i) - m0 * md
    const p1 = floatAt(crossGreen, i) - m1 * md
    const p2 = floatAt(crossBlue, i) - m2 * md
    const g0 = (detA * p0 + detB * p1 + detC * p2) / det
    const g1 = (detB * p0 + minorE * p1 + minorF * p2) / det
    const g2 = (detC * p0 + minorF * p1 + minorH * p2) / det
    const norm = floatAt(normalization, i)

    x[i] = g0 * norm
    y[i] = g1 * norm
    z[i] = g2 * norm
    bias[i] = (md - g0 * m0 - g1 * m1 - g2 * m2) * norm
  }

  return { x, y, z, bias }
}

function buildCoefs(params: BuildCoefParams): CoefGroups {
  const { sourceMean, deltaMean, covariance, cross, normalization, size } = params
  const [meanRed, meanGreen, meanBlue] = deltaMean
  const [crossRed, crossGreen, crossBlue] = cross

  return [
    buildChannelCoefs({
      sourceMean,
      covariance,
      normalization,
      deltaMean: meanRed,
      cross: crossRed,
      size,
    }),
    buildChannelCoefs({
      sourceMean,
      covariance,
      normalization,
      deltaMean: meanGreen,
      cross: crossGreen,
      size,
    }),
    buildChannelCoefs({
      sourceMean,
      covariance,
      normalization,
      deltaMean: meanBlue,
      cross: crossBlue,
      size,
    }),
  ]
}

function buildField(params: BuildFieldParams): Float32Array {
  const { coefs, normalization, width, height, radius, size } = params
  const normalized = boxSum({ source: normalization, width, height, radius })
  const field = new Float32Array(size * 14)

  const groups = [
    coefs[0].x,
    coefs[0].y,
    coefs[0].z,
    coefs[0].bias,
    coefs[1].x,
    coefs[1].y,
    coefs[1].z,
    coefs[1].bias,
    coefs[2].x,
    coefs[2].y,
    coefs[2].z,
    coefs[2].bias,
  ]

  for (const [index, values] of groups.entries()) {
    const sums = boxSum({ source: values, width, height, radius })
    const multiply = index % 4 === 3 ? 255 : 1

    for (let i = 0; i < size; i += 1) {
      field[i * 14 + index] = (floatAt(sums, i) / (floatAt(normalized, i) + 1e-3)) * multiply
    }
  }

  return field
}

export function fitLightField(params: FitFieldParams): Float32Array {
  const { sampled, weights, grid, radius, size } = params

  const meanField: MeanField = {
    weights: weights.weights,
    normalization: weights.normalization,
    width: grid.width,
    height: grid.height,
    radius,
  }

  const moments = computeMoments({
    sourceTracks: sampled.source,
    deltaTracks: sampled.difference,
    field: meanField,
  })

  const coefs = buildCoefs({
    sourceMean: moments.sourceMean,
    deltaMean: moments.deltaMean,
    covariance: moments.covariance,
    cross: moments.cross,
    normalization: weights.normalization,
    size,
  })

  return buildField({
    coefs,
    normalization: weights.normalization,
    width: grid.width,
    height: grid.height,
    radius,
    size,
  })
}

function levelAt(params: LevelAtParams): number | null {
  const { field, index, sampled, sourceTracks, weights, outsideDistance, marginQ, reachQ } = params

  if (
    byteAt(sampled.isArea, index) !== 0 ||
    distanceAt(outsideDistance, index) > marginQ + reachQ * 0.35 ||
    floatAt(weights, index) < 0.5
  ) {
    return null
  }

  const [sourceRed, sourceGreen, sourceBlue] = sourceTracks
  let value = 0

  for (let channel = 0; channel < 3; channel += 1) {
    const j = index * 14 + channel * 4

    const term =
      (floatAt(field, j) * floatAt(sourceRed, index) +
        floatAt(field, j + 1) * floatAt(sourceGreen, index) +
        floatAt(field, j + 2) * floatAt(sourceBlue, index)) *
        255 +
      floatAt(field, j + 3)

    const magnitude = Math.abs(term)

    if (magnitude > value) {
      value = magnitude
    }
  }

  return value
}

export function measureLightLevel(params: LevelParams): number {
  const { field, sampled, sourceTracks, weights, outsideDistance, marginQ, reachQ, size } = params
  const levels: number[] = []

  for (let i = 0; i < size; i += 1) {
    const level = levelAt({
      field,
      index: i,
      sampled,
      sourceTracks,
      weights,
      outsideDistance,
      marginQ,
      reachQ,
    })

    if (!isNil(level)) {
      levels.push(level)
    }
  }

  levels.sort((first, second) => {
    return first - second
  })

  return levels[Math.floor(levels.length * 0.9)] ?? 0
}
