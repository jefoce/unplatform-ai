import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_CHANGE_BAND_RATIO } from '@/core/constants'
import { growMask, shrinkMask } from '@/core/tools/mask/mask-ops'
import { combineMasks, maskBounds } from '@/core/tools/mask/masks'

import { NOISE_HIGH_RATIO } from './change-score'
import { dilateMask } from './dilate'
import { clipToCoverage, coveragePlane } from './mask-coverage'
import type { RgbaPixels } from './pixels'
import { extendsBeyondArea } from './region-extent'
import { safeMarginRegion } from './safe-margin'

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

interface NeighborParams {
  index: number
  width: number
  height: number
}

interface CanGrowParams {
  index: number
  score: Float32Array
  grown: Uint8Array
  covered: Uint8Array
  band: Uint8Array
  threshold: number
}

interface SeedParams {
  area: Uint8Array
  covered: Uint8Array
  grown: Uint8Array
  pending: number[]
}

interface SeedHighParams extends SeedParams {
  score: Float32Array
  high: number
  band: Uint8Array
  width: number
  height: number
}

interface ExpandParams extends SeedParams {
  score: Float32Array
  low: number
  band: Uint8Array
  width: number
  height: number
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
 * Eight-connected neighbors of one pixel index.
 */
function neighbors8(params: NeighborParams): number[] {
  const { index, width, height } = params
  const x = index % width
  const y = (index - x) / width
  const neighbors: number[] = []

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (dx === 0 && dy === 0) {
        continue
      }

      const sampleX = x + dx
      const sampleY = y + dy

      if (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height) {
        continue
      }

      neighbors.push(sampleY * width + sampleX)
    }
  }

  return neighbors
}

/**
 * Dilation the growth may reach, a quarter of the area's longest side.
 */
export function areaBandPx(params: AreaRadiusParams): number {
  const { area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return 0
  }

  const longest = Math.max(bounds.w * width, bounds.h * height)

  return Math.max(3, Math.round(MASK_CHANGE_BAND_RATIO * longest))
}

function canGrow(params: CanGrowParams): boolean {
  const { index, score, grown, covered, band, threshold } = params

  if (grown[index] === 1) {
    return false
  }

  if ((covered[index] ?? 0) === 0 || (band[index] ?? 0) === 0) {
    return false
  }

  return (score[index] ?? 0) > threshold
}

function seedArea(params: SeedParams): void {
  const { area, covered, grown, pending } = params

  for (const [index, value] of area.entries()) {
    if (value === 0 || (covered[index] ?? 0) === 0) {
      continue
    }

    grown[index] = 1
    pending.push(index)
  }
}

function seedHigh(params: SeedHighParams): void {
  const { score, high, covered, grown, pending, band, width, height } = params

  for (const start of [...pending]) {
    for (const neighbor of neighbors8({ index: start, width, height })) {
      if (!canGrow({ index: neighbor, score, grown, covered, band, threshold: high })) {
        continue
      }

      grown[neighbor] = 1
      pending.push(neighbor)
    }
  }
}

/**
 * Hysteresis expansion. Eight-connected pixels join while they beat the low
 * threshold, inside the band and inside the model's coverage.
 */
function expand(params: ExpandParams): void {
  const { score, low, covered, grown, pending, band, width, height } = params

  while (pending.length > 0) {
    const index = pending.pop()

    if (isNil(index)) {
      break
    }

    for (const neighbor of neighbors8({ index, width, height })) {
      if (!canGrow({ index: neighbor, score, grown, covered, band, threshold: low })) {
        continue
      }

      grown[neighbor] = 1
      pending.push(neighbor)
    }
  }
}

/**
 * One hysteresis pass. The area and its high-scoring rim seed the region.
 */
function attemptGrow(params: GrowParams): Uint8Array {
  const { score, area, covered, low, high, band, width, height } = params
  const grown = new Uint8Array(area.length)
  const pending: number[] = []

  seedArea({ area, covered, grown, pending })
  seedHigh({ score, high, area, covered, grown, pending, band, width, height })
  expand({ score, low, area, covered, grown, pending, band, width, height })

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
 * The safe margin always joins the region, so the model's pixels just outside
 * the area are kept even when the change there is too weak to grow. A noise
 * sheet raises the low threshold and retries, then falls back to the margin.
 */
export interface GrownRegion {
  region: Uint8Array
  fallbacks: number
}

export function growRegionDebug(params: GrowRegionParams): GrownRegion {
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

  const margin = safeMarginRegion({ area, width, height, covered })
  let base = combineMasks([margin, grown], area.length)
  const isNoise = isNoiseSheet({ grown, area, band, covered })

  if (isNoise) {
    console.warn('[unplatform-ai] mask merge found a noise sheet, using the safe margin')
    base = margin
  }

  const hasOuter = extendsBeyondArea({
    region: base,
    area,
    width,
    height,
    px: OUTER_CONTENT_MIN_PX,
  })

  if (!hasOuter) {
    return { region: margin, fallbacks: retry + (isNoise ? 1 : 0) }
  }

  const region = cleanRegion({ area: base, width, height })

  clipToCoverage({ region, covered })

  return { region, fallbacks: retry + (isNoise ? 1 : 0) }
}

export function growRegion(params: GrowRegionParams): Uint8Array {
  return growRegionDebug(params).region
}
