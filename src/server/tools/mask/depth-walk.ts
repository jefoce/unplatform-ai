import 'server-only'

import { isNil } from 'lodash-es'

import type { SupportBox } from './border-distance'

export const UNREACHABLE = 65535

const NEIGHBOUR_STEPS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
]

interface ZeroAlphaParams {
  value: number | undefined
}

interface EdgeCheckParams {
  alpha: Uint8Array
  index: number
  x: number
  y: number
  width: number
  height: number
}

interface ZeroNeighborParams {
  alpha: Uint8Array
  index: number
  width: number
}

export interface BoundarySeedParams {
  alpha: Uint8Array
  width: number
  height: number
  box: SupportBox
  active: Uint8Array
  layerDistance: Uint16Array
  queue: Int32Array
}

export interface FloodParams {
  box: SupportBox
  active: Uint8Array
  depthBox: Float32Array
  layerDistance: Uint16Array
  queue: Int32Array
  tail: number
  threshold: number
}

interface FloodState extends FloodParams {
  head: number
  hasEdge: boolean
}

interface VisitCurrentParams {
  state: FloodState
}

interface VisitNeighborParams {
  state: FloodState
  neighbor: number
  currentDepth: number
  nextDistance: number
}

function isZeroAlpha(params: ZeroAlphaParams): boolean {
  return isNil(params.value) || params.value === 0
}

function isImageEdge(params: EdgeCheckParams): boolean {
  const { x, y, width, height } = params

  return x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1
}

function touchesZeroAlpha(params: ZeroNeighborParams): boolean {
  const { alpha, index, width } = params

  if (isZeroAlpha({ value: alpha[index - 1] })) {
    return true
  }

  if (isZeroAlpha({ value: alpha[index + 1] })) {
    return true
  }

  if (isZeroAlpha({ value: alpha[index - width] })) {
    return true
  }

  return isZeroAlpha({ value: alpha[index + width] })
}

function isBoundaryPixel(params: EdgeCheckParams): boolean {
  if (isImageEdge(params)) {
    return true
  }

  return touchesZeroAlpha({
    alpha: params.alpha,
    index: params.index,
    width: params.width,
  })
}

export function seedBoundary(params: BoundarySeedParams): number {
  const { alpha, width, height, box, active, layerDistance, queue } = params
  let tail = 0

  for (let y = 0; y < box.height; y += 1) {
    const imageY = box.top + y

    for (let x = 0; x < box.width; x += 1) {
      const imageX = box.left + x
      const alphaIndex = imageY * width + imageX
      const isInside = (alpha[alphaIndex] ?? 0) > 0

      if (!isInside) {
        continue
      }

      const index = y * box.width + x

      active[index] = 1

      if (
        isBoundaryPixel({
          alpha,
          index: alphaIndex,
          x: imageX,
          y: imageY,
          width,
          height,
        })
      ) {
        layerDistance[index] = 0
        queue[tail] = index
        tail += 1
      }
    }
  }

  return tail
}

function visitNeighbor(params: VisitNeighborParams): boolean {
  const { state, neighbor, currentDepth, nextDistance } = params
  const isActive = (state.active[neighbor] ?? 0) > 0

  if (!isActive) {
    return false
  }

  const neighborDepth = state.depthBox[neighbor] ?? 0

  if (Math.abs(currentDepth - neighborDepth) > state.threshold) {
    return true
  }

  if ((state.layerDistance[neighbor] ?? UNREACHABLE) !== UNREACHABLE) {
    return false
  }

  state.layerDistance[neighbor] = nextDistance

  if (nextDistance < UNREACHABLE) {
    state.queue[state.tail] = neighbor
    state.tail += 1
  }

  return false
}

function visitCurrent(params: VisitCurrentParams): void {
  const { state } = params
  const current = state.queue[state.head] ?? 0

  state.head += 1

  const x = current % state.box.width
  const y = (current - x) / state.box.width
  const currentDepth = state.depthBox[current] ?? 0
  const nextDistance = Math.min(UNREACHABLE, (state.layerDistance[current] ?? 0) + 1)

  for (const [dx, dy] of NEIGHBOUR_STEPS) {
    const neighborX = x + dx
    const neighborY = y + dy

    const isInside =
      neighborX >= 0 &&
      neighborY >= 0 &&
      neighborX < state.box.width &&
      neighborY < state.box.height

    if (!isInside) {
      continue
    }

    const neighbor = neighborY * state.box.width + neighborX
    const hasEdge = visitNeighbor({ state, neighbor, currentDepth, nextDistance })

    if (hasEdge) {
      state.hasEdge = true
    }
  }
}

export function floodDepthLayers(params: FloodParams): boolean {
  const state: FloodState = { ...params, head: 0, hasEdge: false }

  while (state.head < state.tail) {
    visitCurrent({ state })
  }

  return state.hasEdge
}
