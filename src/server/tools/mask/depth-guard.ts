import 'server-only'

import { clamp, isEmpty, isNil } from 'lodash-es'

import { MASK_DOF } from '@/core/constants'

import type { SupportBox } from './border-distance'
import { floodDepthLayers, seedBoundary, UNREACHABLE } from './depth-walk'

export interface MaskDepthMap {
  data: Float32Array
  width: number
  height: number
}

export interface DepthGuardField {
  box: SupportBox
  layerDistance: Uint16Array
}

export interface BuildDepthGuardParams {
  alpha: Uint8Array
  width: number
  height: number
  box: SupportBox
  depth: MaskDepthMap
}

interface SampleDepthParams {
  depth: MaskDepthMap
  min: number
  range: number
  box: SupportBox
  width: number
  height: number
}

interface DepthRange {
  min: number
  range: number
}

const DEPTH_RANGE_EPSILON = 1e-6

function sampleDepthBox(params: SampleDepthParams): Float32Array {
  const { depth, min, range, box, width, height } = params
  const values = new Float32Array(box.width * box.height)
  const columnMap = new Int32Array(box.width)
  const rowMap = new Int32Array(box.height)

  for (let x = 0; x < box.width; x += 1) {
    columnMap[x] = clamp(
      Math.floor(((box.left + x + 0.5) * depth.width) / width),
      0,
      depth.width - 1,
    )
  }

  for (let y = 0; y < box.height; y += 1) {
    rowMap[y] = clamp(
      Math.floor(((box.top + y + 0.5) * depth.height) / height),
      0,
      depth.height - 1,
    )
  }

  for (let y = 0; y < box.height; y += 1) {
    const depthRow = (rowMap[y] ?? 0) * depth.width

    for (let x = 0; x < box.width; x += 1) {
      const value = depth.data[depthRow + (columnMap[x] ?? 0)] ?? min

      values[y * box.width + x] = (value - min) / range
    }
  }

  return values
}

function depthRange(depth: MaskDepthMap): DepthRange | null {
  if (depth.width <= 0 || depth.height <= 0 || isEmpty(depth.data)) {
    return null
  }

  let min = Infinity
  let max = -Infinity

  for (const value of depth.data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  if (!Number.isFinite(min) || max - min <= DEPTH_RANGE_EPSILON) {
    return null
  }

  return { min, range: max - min }
}

/**
 * Depth layer distances from the alpha border. Pixels are only reachable
 * across neighbours whose normalized depth differs by at most the threshold,
 * so a band cannot cross a foreground or background boundary. A flat depth
 * map returns null because it has no layer boundary.
 */
export function buildDepthGuard(params: BuildDepthGuardParams): DepthGuardField | null {
  const { alpha, width, height, box, depth } = params
  const range = depthRange(depth)

  if (isNil(range)) {
    return null
  }

  const size = box.width * box.height

  const depthBox = sampleDepthBox({
    depth,
    min: range.min,
    range: range.range,
    box,
    width,
    height,
  })

  const active = new Uint8Array(size)
  const layerDistance = new Uint16Array(size).fill(UNREACHABLE)
  const queue = new Int32Array(size)

  const tail = seedBoundary({
    alpha,
    width,
    height,
    box,
    active,
    layerDistance,
    queue,
  })

  const hasEdge = floodDepthLayers({
    box,
    active,
    depthBox,
    layerDistance,
    queue,
    tail,
    threshold: MASK_DOF.depthEdge,
  })

  if (!hasEdge) {
    return null
  }

  return { box, layerDistance }
}
