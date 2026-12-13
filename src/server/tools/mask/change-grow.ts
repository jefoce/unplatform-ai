import 'server-only'

import { isNil } from 'lodash-es'

import { growMask, shrinkMask } from '@/core/tools/mask/mask-ops'
import { maskBounds } from '@/core/tools/mask/masks'

import { NOISE_HIGH_RATIO } from './change-score'
import { dilateMask } from './dilate'
import { clipToCoverage, coveragePlane } from './mask-coverage'
import type { RgbaPixels } from './pixels'
import { extendsBeyondArea } from './region-extent'

const CHANGE_BAND_RATIO = 0.25
const NOISE_SHEET_RATIO = 0.6
const NOISE_RETRY_FACTOR = 1.5
const NOISE_RETRY_LIMIT = 3
const HOLE_CLOSE_PX = 2
const EDGE_DILATE_PX = 2
const OUTER_CONTENT_MIN_PX = 4

interface AreaRadiusParams {
  area: Uint8Array
  width: number
  height: number
}

/**
 * Fixed-capacity stack of pixel indexes, one entry per pixel at most.
 */
interface PixelStack {
  data: Int32Array
  size: number
}

/**
 * Mutable walk state reused for every popped pixel, so no per-pixel object.
 */
interface WalkParams {
  score: Float32Array
  covered: Uint8Array
  grown: Uint8Array
  band: Uint8Array
  pending: PixelStack
  width: number
  height: number
  threshold: number
  neighbor: number
}

interface SeedParams {
  area: Uint8Array
  covered: Uint8Array
  grown: Uint8Array
  pending: PixelStack
}

interface GrowParams {
  score: Float32Array
  area: Uint8Array
  covered: Uint8Array
  low: number
  high: number
  band: Uint8Array
  width: number
  height: number
}

interface SheetParams {
  grown: Uint8Array
  area: Uint8Array
  band: Uint8Array
  covered: Uint8Array
}

export interface GrowRegionParams {
  score: Float32Array
  area: Uint8Array
  model: RgbaPixels
  isFullFrame: boolean
  low: number
  high: number
  width: number
  height: number
}

/**
 * Dilation the growth may reach, a quarter of the area's longest side.
 */
function areaBandPx(params: AreaRadiusParams): number {
  const { area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return 0
  }

  const longest = Math.max(bounds.w * width, bounds.h * height)

  return Math.max(3, Math.round(CHANGE_BAND_RATIO * longest))
}

function pushIndex(stack: PixelStack, index: number): void {
  if (stack.size >= stack.data.length) {
    return
  }

  stack.data[stack.size] = index
  stack.size += 1
}

function seedArea(params: SeedParams): void {
  const { area, covered, grown, pending } = params

  for (const [index, value] of area.entries()) {
    if (value === 0 || (covered[index] ?? 0) === 0) {
      continue
    }

    grown[index] = 1
    pushIndex(pending, index)
  }
}

/**
 * True when one neighbor may join the growth.
 */
function canEnter(walk: WalkParams): boolean {
  const { score, covered, grown, band, threshold, neighbor } = walk

  if (grown[neighbor] === 1) {
    return false
  }

  if ((covered[neighbor] ?? 0) === 0 || (band[neighbor] ?? 0) === 0) {
    return false
  }

  return (score[neighbor] ?? 0) > threshold
}

/**
 * Eight-connected neighbor offsets in x and y.
 */
const NEIGHBOR_OFFSETS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const

/**
 * One pixel's eight neighbors join when they beat the threshold inside the band
 * and the model's coverage.
 */
function growAround(params: WalkParams, index: number): void {
  const { pending, width, height } = params
  const x = index % width
  const y = (index - x) / width

  for (const [dx, dy] of NEIGHBOR_OFFSETS) {
    const sampleX = x + dx
    const sampleY = y + dy

    if (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height) {
      continue
    }

    params.neighbor = sampleY * width + sampleX

    if (!canEnter(params)) {
      continue
    }

    params.grown[params.neighbor] = 1
    pushIndex(pending, params.neighbor)
  }
}

function seedHigh(walk: WalkParams): void {
  const { pending } = walk
  const seedCount = pending.size

  // Only the area seeds seed the high rim, so the size is captured up front.
  for (let seed = 0; seed < seedCount; seed += 1) {
    growAround(walk, pending.data[seed] ?? 0)
  }
}

/**
 * Hysteresis expansion. Eight-connected pixels join while they beat the low
 * threshold, inside the band and inside the model's coverage.
 */
function expand(walk: WalkParams): void {
  const { pending } = walk
  let head = 0

  while (head < pending.size) {
    growAround(walk, pending.data[head] ?? 0)
    head += 1
  }
}

/**
 * One hysteresis pass. The area and its high-scoring rim seed the region.
 */
function attemptGrow(params: GrowParams): Uint8Array {
  const { score, area, covered, low, high, band, width, height } = params
  const grown = new Uint8Array(area.length)
  const pending: PixelStack = { data: new Int32Array(area.length), size: 0 }

  const walk: WalkParams = {
    score,
    covered,
    grown,
    band,
    pending,
    width,
    height,
    threshold: high,
    neighbor: 0,
  }

  seedArea({ area, covered, grown, pending })
  seedHigh(walk)

  walk.threshold = low
  expand(walk)

  return grown
}

/**
 * Whether the growth filled the band outside the area, the signature of a
 * noise sheet rather than real content.
 */
function isNoiseSheet(params: SheetParams): boolean {
  const { grown, area, band, covered } = params
  let bandCount = 0
  let grownCount = 0

  for (const [index, value] of band.entries()) {
    if (value === 0 || (area[index] ?? 0) !== 0 || (covered[index] ?? 0) === 0) {
      continue
    }

    bandCount += 1

    if (grown[index] === 1) {
      grownCount += 1
    }
  }

  return bandCount > 0 && grownCount > bandCount * NOISE_SHEET_RATIO
}

/**
 * Closes pinholes, then dilates for antialiased edges.
 */
function cleanRegion(params: AreaRadiusParams): Uint8Array {
  const { area, width, height } = params

  const closed = shrinkMask({
    mask: growMask({ mask: area, width, height, px: HOLE_CLOSE_PX }),
    width,
    height,
    px: HOLE_CLOSE_PX,
  })

  return growMask({ mask: closed, width, height, px: EDGE_DILATE_PX })
}

/**
 * Grows the painted areas into the content the model actually drew, in both
 * full-frame and placed-box mode, then closes holes and dilates for edges.
 *
 * A noise sheet raises the low threshold and retries, then falls back to the
 * area alone. A change confined to the area returns the area so the final
 * feather stays inside it. Content past the area returns the cleaned region.
 */
export function growRegion(params: GrowRegionParams): Uint8Array {
  const { score, area, model, isFullFrame, width, height } = params
  const covered = coveragePlane({ model, isFullFrame })

  const band = dilateMask({
    mask: area,
    width,
    height,
    radius: areaBandPx({ area, width, height }),
  })

  let low = params.low
  let high = params.high
  let grown = attemptGrow({ score, area, covered, low, high, band, width, height })
  let retry = 0

  while (isNoiseSheet({ grown, area, band, covered }) && retry < NOISE_RETRY_LIMIT) {
    retry += 1
    low *= NOISE_RETRY_FACTOR
    high = low * NOISE_HIGH_RATIO
    grown = attemptGrow({ score, area, covered, low, high, band, width, height })
  }

  if (isNoiseSheet({ grown, area, band, covered })) {
    console.warn('[unplatform-ai] mask merge found a noise sheet, using the area alone')

    return new Uint8Array(area)
  }

  const hasOuter = extendsBeyondArea({
    region: grown,
    area,
    width,
    height,
    px: OUTER_CONTENT_MIN_PX,
  })

  if (!hasOuter) {
    return new Uint8Array(area)
  }

  const region = cleanRegion({ area: grown, width, height })

  clipToCoverage({ region, covered })

  return region
}
