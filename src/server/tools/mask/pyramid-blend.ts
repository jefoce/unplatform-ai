import 'server-only'

import { clamp, isNil } from 'lodash-es'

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

export interface BlendChannelParams {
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

interface WritePixelParams {
  source: RgbaPixels
  model: RgbaPixels
  out: Buffer
  blended: Plane[]
  alpha: Uint8Array
  index: number
}

interface ChannelValueParams {
  source: RgbaPixels
  model: RgbaPixels
  blended: Plane[]
  mask: number
  layer: number
  index: number
  channel: number
}

interface BlendPlanesParams {
  first: Plane
  second: Plane
  weight: Plane
}

/**
 * Blend weight per pixel: the feathered mask times the model layer alpha.
 */
export function weightPlane(params: BlendPyramidParams): Plane {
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

export function blendLaplacians(params: BlendChannelParams): Plane {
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

function channelValue(params: ChannelValueParams): number {
  const { source, model, blended, mask, layer, index, channel } = params
  const offset = index * 4 + channel
  const sourceValue = source.data[offset] ?? 0
  const modelValue = model.data[offset] ?? 0

  if (mask === 255 && layer === 255) {
    return modelValue
  }

  if (mask > 0 && layer > 0) {
    return clamp(Math.round((blended[channel] as Plane).data[index] ?? sourceValue), 0, 255)
  }

  return sourceValue
}

/**
 * Final pixel from the model at full mask, the blend in the feather, the
 * source outside it. Keeps the area outside the feather byte-identical.
 */
function writePixel(params: WritePixelParams): void {
  const { source, model, out, blended, alpha, index } = params
  const offset = index * 4
  const mask = alpha[index] ?? 0
  const layer = model.data[offset + 3] ?? 255

  out[offset + 3] = source.data[offset + 3] ?? 255

  for (const channel of [0, 1, 2]) {
    out[offset + channel] = channelValue({ source, model, blended, mask, layer, index, channel })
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

  const blended = [0, 1, 2].map((channel) => {
    return blendLaplacians({ source, model, weightPyramid, levels, channel })
  })

  const out = Buffer.alloc(source.data.length)

  for (let index = 0; index < width * height; index += 1) {
    writePixel({ source, model, out, blended, alpha, index })
  }

  return out
}
