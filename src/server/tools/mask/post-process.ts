import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { MASK_FEATHER_MAX_PX } from '@/core/constants'
import { featherMask } from '@/core/tools/mask/mask-ops'

import { areaDilationPx } from './colour-fit'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

const CHANGE_DIFF_THRESHOLD = 16
const FINAL_FEATHER_RATIO = 0.02
const FINAL_FEATHER_MIN_PX = 8

export interface FinalMaskParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array

  /**
   * Whether the model covers the whole frame. A layer placed into the area
   * box cannot show a change that crosses the area edge.
   */
  isFullFrame: boolean
}

interface CandidateParams {
  source: RgbaPixels
  model: RgbaPixels
}

interface PixelDiffParams {
  source: RgbaPixels
  model: RgbaPixels
  offset: number
}

interface ChangeMaskParams {
  candidate: Uint8Array
  near: Uint8Array
  width: number
  height: number
}

interface WalkParams {
  start: number
  candidate: Uint8Array
  near: Uint8Array
  visited: Uint8Array
  width: number
  height: number
}

interface WalkResult {
  members: number[]
  hasTouch: boolean
}

interface NeighborParams {
  index: number
  width: number
  height: number
}

function neighborsOf(params: NeighborParams): number[] {
  const { index, width, height } = params
  const x = index % width
  const y = (index - x) / width
  const neighbors: number[] = []

  if (x > 0) {
    neighbors.push(index - 1)
  }

  if (x < width - 1) {
    neighbors.push(index + 1)
  }

  if (y > 0) {
    neighbors.push(index - width)
  }

  if (y < height - 1) {
    neighbors.push(index + width)
  }

  return neighbors
}

function walkComponent(params: WalkParams): WalkResult {
  const { start, candidate, near, visited, width, height } = params
  const pending = [start]
  const members: number[] = []
  let hasTouch = false

  visited[start] = 1

  while (pending.length > 0) {
    const index = pending.pop()

    if (isNil(index)) {
      break
    }

    members.push(index)
    hasTouch = hasTouch || (near[index] ?? 0) !== 0

    for (const neighbor of neighborsOf({ index, width, height })) {
      if (candidate[neighbor] !== 1 || visited[neighbor] === 1) {
        continue
      }

      visited[neighbor] = 1
      pending.push(neighbor)
    }
  }

  return { members, hasTouch }
}

/**
 * Keeps the difference blobs that touch the dilated area, so an object the
 * model drew across the box edge stays whole.
 */
function connectedChange(params: ChangeMaskParams): Uint8Array {
  const { candidate, near, width, height } = params
  const keep = new Uint8Array(candidate.length)
  const visited = new Uint8Array(candidate.length)

  for (const [start, value] of candidate.entries()) {
    if (value !== 1 || visited[start] === 1) {
      continue
    }

    const { members, hasTouch } = walkComponent({
      start,
      candidate,
      near,
      visited,
      width,
      height,
    })

    if (!hasTouch) {
      continue
    }

    for (const member of members) {
      keep[member] = 255
    }
  }

  return keep
}

function pixelDiff(params: PixelDiffParams): number {
  const { source, model, offset } = params
  let max = 0

  for (const channel of [0, 1, 2]) {
    const modelValue = model.data[offset + channel] ?? 0
    const sourceValue = source.data[offset + channel] ?? 0

    max = Math.max(max, Math.abs(modelValue - sourceValue))
  }

  return max
}

function changeCandidate(params: CandidateParams): Uint8Array {
  const { source, model } = params
  const candidate = new Uint8Array(source.width * source.height)

  for (const index of candidate.keys()) {
    const offset = index * 4

    if ((model.data[offset + 3] ?? 255) === 0) {
      continue
    }

    if (pixelDiff({ source, model, offset }) > CHANGE_DIFF_THRESHOLD) {
      candidate[index] = 1
    }
  }

  return candidate
}

/**
 * Feather width for the final mask, about two percent of the short side.
 */
function finalFeatherPx(width: number, height: number): number {
  const ratio = Math.round(Math.min(width, height) * FINAL_FEATHER_RATIO)

  return clamp(Math.max(FINAL_FEATHER_MIN_PX, ratio), 0, MASK_FEATHER_MAX_PX)
}

/**
 * Area plus the change blobs touching it, feathered for the final paste.
 * The feather is clipped to the hard region so the write never spreads past it.
 */
export function buildFinalMask(params: FinalMaskParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const region = new Uint8Array(area)

  if (isFullFrame) {
    const candidate = changeCandidate({ source, model })
    const radius = areaDilationPx({ area, width, height })
    const near = dilateMask({ mask: area, width, height, radius })
    const change = connectedChange({ candidate, near, width, height })

    for (const [index, value] of region.entries()) {
      region[index] = Math.max(value, change[index] ?? 0)
    }
  }

  const feathered = featherMask({ mask: region, width, height, px: finalFeatherPx(width, height) })

  for (const [index, value] of feathered.entries()) {
    feathered[index] = Math.min(value, region[index] ?? 0)
  }

  return feathered
}
