import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_CHANGE_BAND_RATIO } from '@/core/constants'
import { maskBounds } from '@/core/tools/mask/masks'

import { deltaE76, rgbToLab } from './color-lab'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

/**
 * Weight of the Sobel gradient difference next to the Lab distance. A thin
 * line ten levels from its background scores below the ΔE cutoff on colour
 * alone, but its new edge lifts the score over the high threshold.
 */
const STRUCTURE_WEIGHT = 3

const NOISE_LOW_FLOOR = 6
const NOISE_MAD_FACTOR = 3

export const NOISE_HIGH_RATIO = 2

export interface ScoreParams {
  source: RgbaPixels
  model: RgbaPixels
}

interface SobelParams {
  plane: Float32Array
  width: number
  height: number
  index: number
}

export interface ThresholdParams {
  score: Float32Array
  area: Uint8Array
  width: number
  height: number
}

export interface Thresholds {
  low: number
  high: number
}

interface MedianParams {
  values: number[]
}

function medianOf(params: MedianParams): number {
  const { values } = params

  if (values.length === 0) {
    return 0
  }

  const sorted = [...values].sort((first, second) => {
    return first - second
  })

  const middle = Math.floor(sorted.length / 2)

  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0
  }

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

/**
 * Sobel gradient magnitude of a luminance plane, normalized to L levels.
 * The borders clamp, so a change at the frame edge still scores.
 */
function sobelAt(params: SobelParams): number {
  const { plane, width, height, index } = params
  const x = index % width
  const y = (index - x) / width
  const left = Math.max(0, x - 1)
  const right = Math.min(width - 1, x + 1)
  const top = Math.max(0, y - 1)
  const bottom = Math.min(height - 1, y + 1)

  const at = (sampleX: number, sampleY: number): number => {
    return plane[sampleY * width + sampleX] ?? 0
  }

  const topLeft = at(left, top)
  const topMid = at(x, top)
  const topRight = at(right, top)
  const midLeft = at(left, y)
  const midRight = at(right, y)
  const lowLeft = at(left, bottom)
  const lowMid = at(x, bottom)
  const lowRight = at(right, bottom)

  const gradientX = topRight + 2 * midRight + lowRight - (topLeft + 2 * midLeft + lowLeft)
  const gradientY = lowLeft + 2 * lowMid + lowRight - (topLeft + 2 * topMid + topRight)

  return Math.hypot(gradientX, gradientY) / 8
}

/**
 * Per-pixel change score: Lab distance, raised by the difference of the
 * Sobel gradient magnitude on L so thin low-contrast structure counts too.
 */
export function scorePlane(params: ScoreParams): Float32Array {
  const { source, model } = params
  const { width, height } = source
  const count = width * height
  const score = new Float32Array(count)
  const sourceL = new Float32Array(count)
  const modelL = new Float32Array(count)

  for (const index of score.keys()) {
    const offset = index * 4

    const sourceLab = rgbToLab([
      source.data[offset] ?? 0,
      source.data[offset + 1] ?? 0,
      source.data[offset + 2] ?? 0,
    ])

    const modelLab = rgbToLab([
      model.data[offset] ?? 0,
      model.data[offset + 1] ?? 0,
      model.data[offset + 2] ?? 0,
    ])

    sourceL[index] = sourceLab.l
    modelL[index] = modelLab.l
    score[index] = deltaE76(sourceLab, modelLab)
  }

  for (const index of score.keys()) {
    const sourceGradient = sobelAt({ plane: sourceL, width, height, index })
    const modelGradient = sobelAt({ plane: modelL, width, height, index })
    const structure = Math.abs(modelGradient - sourceGradient)

    score[index] = Math.max(score[index] ?? 0, STRUCTURE_WEIGHT * structure)
  }

  return score
}

/**
 * Low and high thresholds from the score in the unchanged ring past the growth
 * band, so each image sets its own noise floor without the area's own content.
 */
export function ringThresholds(params: ThresholdParams): Thresholds {
  const { score, area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })
  const longest = isNil(bounds) ? 0 : Math.max(bounds.w * width, bounds.h * height)
  const innerRadius = Math.max(1, Math.round(MASK_CHANGE_BAND_RATIO * longest))
  const outerRadius = Math.max(innerRadius + 2, innerRadius * 2)
  const inner = dilateMask({ mask: area, width, height, radius: innerRadius })
  const outer = dilateMask({ mask: area, width, height, radius: outerRadius })
  const samples: number[] = []

  for (const [index, value] of outer.entries()) {
    if (value === 0 || (inner[index] ?? 0) !== 0) {
      continue
    }

    samples.push(score[index] ?? 0)
  }

  const median = medianOf({ values: samples })

  const deviations = samples.map((value) => {
    return Math.abs(value - median)
  })

  const mad = medianOf({ values: deviations })
  const low = Math.max(NOISE_LOW_FLOOR, median + NOISE_MAD_FACTOR * mad)

  return { low, high: low * NOISE_HIGH_RATIO }
}
