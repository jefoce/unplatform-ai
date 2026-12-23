import 'server-only'

import { MASK_LIGHT } from '@/core/constants'

import { boxSum, type ChannelTracks, distances, type SampledCells } from './light-grid'
import { byteAt, distanceAt, floatAt } from './read-at'

export interface SupportFieldParams {
  sampled: SampledCells
  width: number
  height: number
  short: number
  cell: number
  marginPx: number
  bandPx: number
  reach: number
}

export interface SupportFields {
  outsideDistance: Float64Array
  marginQ: number
  reachQ: number
  modelWeight: Float32Array
  lightWeight: Float32Array
}

interface NotSupportParams {
  isArea: Uint8Array
  isSupport: Uint8Array
  outsideDistance: Float64Array
  marginQ: number
  size: number
}

interface GrownMaskParams {
  notSupport: Uint8Array
  supportDistance: Float64Array
  closePx: number
  size: number
}

interface ModelWeightParams {
  grown: Uint8Array
  insideDistance: Float64Array
  closePx: number
  rampQ: number
  size: number
}

interface LightWeightParams {
  isArea: Uint8Array
  outsideDistance: Float64Array
  marginQ: number
  reachQ: number
  size: number
}

export interface WeightParams {
  sampled: SampledCells
  width: number
  height: number
  radius: number
}

export interface WeightFields {
  weights: Float32Array
  normalization: Float32Array
}

interface HighFrequencyParams {
  difference: ChannelTracks
  width: number
  height: number
  size: number
}

interface WeightFieldParams {
  highFrequency: Float32Array
  difference: ChannelTracks
  isArea: Uint8Array
  width: number
  height: number
  size: number
}

function smooth(value: number): number {
  if (value <= 0) {
    return 0
  }

  if (value >= 1) {
    return 1
  }

  const t = value

  return t * t * (3 - 2 * t)
}

function buildNotSupportMask(params: NotSupportParams): Uint8Array {
  const { isArea, isSupport, outsideDistance, marginQ, size } = params
  const notSupport = new Uint8Array(size)

  for (let i = 0; i < size; i += 1) {
    if (
      byteAt(isSupport, i) !== 0 ||
      byteAt(isArea, i) !== 0 ||
      distanceAt(outsideDistance, i) <= marginQ
    ) {
      notSupport[i] = 0
    } else {
      notSupport[i] = 1
    }
  }

  return notSupport
}

function buildGrownMask(params: GrownMaskParams): Uint8Array {
  const { notSupport, supportDistance, closePx, size } = params
  const grown = new Uint8Array(size)

  for (let i = 0; i < size; i += 1) {
    if (byteAt(notSupport, i) === 0 || distanceAt(supportDistance, i) <= closePx) {
      grown[i] = 1
    } else {
      grown[i] = 0
    }
  }

  return grown
}

function buildModelWeightField(params: ModelWeightParams): Float32Array {
  const { grown, insideDistance, closePx, rampQ, size } = params
  const field = new Float32Array(size)

  for (let i = 0; i < size; i += 1) {
    if (byteAt(grown, i) === 0) {
      field[i] = 0
    } else {
      field[i] = smooth((distanceAt(insideDistance, i) - closePx) / rampQ)
    }
  }

  return field
}

function buildLightWeightField(params: LightWeightParams): Float32Array {
  const { isArea, outsideDistance, marginQ, reachQ, size } = params
  const field = new Float32Array(size)

  for (let i = 0; i < size; i += 1) {
    if (byteAt(isArea, i) === 0) {
      field[i] = 1 - smooth((distanceAt(outsideDistance, i) - marginQ) / reachQ)
    } else {
      field[i] = 1
    }
  }

  return field
}

export function buildSupportFields(params: SupportFieldParams): SupportFields {
  const { sampled, width, height, short, cell, marginPx, bandPx, reach } = params
  const { isArea, isSupport } = sampled
  const size = isArea.length

  const notArea = isArea.map((value) => {
    return 1 - value
  })

  const outsideDistance = distances({ mask: notArea, width, height })
  const closePx = Math.max(1, Math.round((short * MASK_LIGHT.close) / cell))
  const marginQ = marginPx / cell

  const notSupport = buildNotSupportMask({
    isArea,
    isSupport,
    outsideDistance,
    marginQ,
    size,
  })

  const supportDistance = distances({ mask: notSupport, width, height })
  const grown = buildGrownMask({ notSupport, supportDistance, closePx, size })
  const insideDistance = distances({ mask: grown, width, height })
  const rampQ = Math.max(bandPx, short * MASK_LIGHT.ramp) / cell
  const reachQ = reach / cell
  const modelWeight = buildModelWeightField({ grown, insideDistance, closePx, rampQ, size })
  const lightWeight = buildLightWeightField({ isArea, outsideDistance, marginQ, reachQ, size })

  return { outsideDistance, marginQ, reachQ, modelWeight, lightWeight }
}

function buildHighFrequency(params: HighFrequencyParams): Float32Array {
  const { difference, width, height, size } = params
  const highFrequency = new Float32Array(size)
  const ones = new Float32Array(size).fill(1)
  const count = boxSum({ source: ones, width, height, radius: 2 })

  for (const track of difference) {
    const blurred = boxSum({ source: track, width, height, radius: 2 })

    for (let i = 0; i < size; i += 1) {
      const value = floatAt(track, i) - floatAt(blurred, i) / floatAt(count, i)

      highFrequency[i] = Math.max(floatAt(highFrequency, i), Math.abs(value))
    }
  }

  return highFrequency
}

function buildWeightField(params: WeightFieldParams): Float32Array {
  const { highFrequency, difference, isArea, width, height, size } = params
  const weights = new Float32Array(size)
  const sums = boxSum({ source: highFrequency, width, height, radius: 1 })
  const ones = new Float32Array(size).fill(1)
  const countOne = boxSum({ source: ones, width, height, radius: 1 })
  const [deltaRed, deltaGreen, deltaBlue] = difference

  for (let i = 0; i < size; i += 1) {
    const v = ((floatAt(sums, i) / floatAt(countOne, i)) * 255) / MASK_LIGHT.hf

    const big =
      (Math.max(
        Math.abs(floatAt(deltaRed, i)),
        Math.abs(floatAt(deltaGreen, i)),
        Math.abs(floatAt(deltaBlue, i)),
      ) *
        255) /
      MASK_LIGHT.object

    if (byteAt(isArea, i) === 0) {
      weights[i] = Math.exp(-v * v - big ** 4)
    } else {
      weights[i] = 0
    }
  }

  return weights
}

export function buildWeights(params: WeightParams): WeightFields {
  const { sampled, width, height, radius } = params
  const { difference, isArea } = sampled
  const size = isArea.length
  const highFrequency = buildHighFrequency({ difference, width, height, size })

  const weights = buildWeightField({
    highFrequency,
    difference,
    isArea,
    width,
    height,
    size,
  })

  const normalization = boxSum({ source: weights, width, height, radius })

  return { weights, normalization }
}
