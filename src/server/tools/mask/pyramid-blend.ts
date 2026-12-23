import 'server-only'

import { isNil } from 'lodash-es'

import type { RgbaPixels } from './pixels'
import {
  addPlanes,
  channelPlane,
  gaussianPyramid,
  levelsFor,
  makePlane,
  type Plane,
  upsample,
} from './pyramid-planes'
import { byteAt, floatAt } from './read-at'

const readByte = byteAt
const readFloat = floatAt

interface BlendChannelParams {
  source: RgbaPixels
  model: RgbaPixels
  weightPyramid: Plane[]
  levels: number
  channel: number
}

export interface BlendPyramidParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
}

const CHANNELS = [0, 1, 2] as const

interface BlendPlanesParams {
  first: Plane
  second: Plane
  weight: Plane
}

/**
 * Blend weight per pixel: the feathered mask times the model layer alpha.
 */
function weightPlane(params: BlendPyramidParams): Plane {
  const { model, alpha } = params
  const plane = makePlane(model.width, model.height)

  for (let index = 0; index < plane.data.length; index += 1) {
    const mask = (alpha[index] ?? 0) / 255
    const layer = (model.data[index * 4 + 3] ?? 255) / 255

    plane.data[index] = mask * layer
  }

  return plane
}

function laplacianAt(pyramid: Plane[], level: number): Plane {
  const plane = pyramid[level] as Plane
  const next = pyramid[level + 1]

  if (isNil(next)) {
    return plane
  }

  const expanded = upsample({ plane: next, width: plane.width, height: plane.height })
  const out = makePlane(plane.width, plane.height)

  for (let index = 0; index < plane.data.length; index += 1) {
    out.data[index] = (plane.data[index] ?? 0) - (expanded.data[index] ?? 0)
  }

  return out
}

function blendPlanes(params: BlendPlanesParams): Plane {
  const { first, second, weight } = params
  const out = makePlane(first.width, first.height)

  for (let index = 0; index < out.data.length; index += 1) {
    const ratio = weight.data[index] ?? 0

    out.data[index] = (first.data[index] ?? 0) * (1 - ratio) + (second.data[index] ?? 0) * ratio
  }

  return out
}

function blendLaplacians(params: BlendChannelParams): Plane {
  const { source, model, weightPyramid, levels, channel } = params
  const sourcePyramid = gaussianPyramid(channelPlane(source, channel), levels)
  const modelPyramid = gaussianPyramid(channelPlane(model, channel), levels)
  let acc = makePlane(1, 1)

  for (let level = levels - 1; level >= 0; level -= 1) {
    const weightPlaneAtLevel = weightPyramid[level] as Plane
    const sourceLevel = sourcePyramid[level] as Plane
    const modelLevel = modelPyramid[level] as Plane
    const isTop = level === levels - 1

    if (isTop) {
      acc = blendPlanes({ first: sourceLevel, second: modelLevel, weight: weightPlaneAtLevel })

      continue
    }

    const base = blendPlanes({
      first: laplacianAt(sourcePyramid, level),
      second: laplacianAt(modelPyramid, level),
      weight: weightPlaneAtLevel,
    })

    const expanded = upsample({ plane: acc, width: sourceLevel.width, height: sourceLevel.height })

    acc = addPlanes(base, expanded)
  }

  return acc
}

interface WriteChannelParams {
  sourceData: Buffer
  modelData: Buffer
  out: Buffer
  alpha: Uint8Array
  plane: Plane
  channel: number
  pixelCount: number
}

function writeBlendedChannel(params: WriteChannelParams): void {
  const { sourceData, modelData, out, alpha, plane, channel, pixelCount } = params

  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4 + channel
    const mask = readByte(alpha, index)
    const layer = modelData[index * 4 + 3] ?? 255
    const sourceValue = sourceData[offset] ?? 0
    const modelValue = modelData[offset] ?? 0

    if (mask === 255 && layer === 255) {
      out[offset] = modelValue
      continue
    }

    if (mask > 0 && layer > 0) {
      const value = Math.round(readFloat(plane.data, index))

      out[offset] = Math.min(255, Math.max(0, value))
      continue
    }

    out[offset] = sourceValue
  }
}

/**
 * Multi-band blend of the model into the source through the feathered mask.
 * Low frequencies blend wide and high frequencies narrow, so the seam never
 * shows as a step. Pixels at 0 stay the source, pixels at 255 the model.
 */
export function blendPyramid(params: BlendPyramidParams): Buffer {
  const { source, model, alpha } = params
  const { width, height } = source
  const levels = levelsFor(width, height)
  const weightPyramid = gaussianPyramid(weightPlane(params), levels)

  const blended: [Plane, Plane, Plane] = [
    blendLaplacians({ source, model, weightPyramid, levels, channel: 0 }),
    blendLaplacians({ source, model, weightPyramid, levels, channel: 1 }),
    blendLaplacians({ source, model, weightPyramid, levels, channel: 2 }),
  ]

  const out = Buffer.alloc(source.data.length)
  const pixelCount = width * height

  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4 + 3

    out[offset] = source.data[offset] ?? 255
  }

  for (const channel of CHANNELS) {
    writeBlendedChannel({
      sourceData: source.data,
      modelData: model.data,
      out,
      alpha,
      plane: blended[channel],
      channel,
      pixelCount,
    })
  }

  return out
}
