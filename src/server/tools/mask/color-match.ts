import 'server-only'

import { isNil } from 'lodash-es'

import {
  MASK_COLOR_MATCH_MIN_RING_PX,
  MASK_COLOR_MATCH_RING_PX,
  MASK_COLOR_MATCH_STRENGTH,
} from '@/core/constants'

import { deltaE76, type Lab, labToRgb, rgbToLab } from './color-lab'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

const SIGMA_EPSILON = 1e-6

export interface ColorMatchParams {
  reference: RgbaPixels
  target: RgbaPixels
  mask: Uint8Array
}

export interface ColorMatchMeasureParams {
  reference: RgbaPixels
  target: RgbaPixels
  mask: Uint8Array
}

interface LabStats {
  mean: Lab
  sigma: Lab
}

interface LabSums {
  l: number
  a: number
  b: number
  ll: number
  aa: number
  bb: number
  count: number
}

interface RingPair {
  reference: LabStats
  target: LabStats
}

interface RingStatsParams {
  reference: RgbaPixels
  target: RgbaPixels
  mask: Uint8Array
  ring: Uint8Array
}

interface TransferParams {
  value: number
  meanRef: number
  meanTarget: number
  scale: number
}

interface ApplyTransferParams {
  target: RgbaPixels
  mask: Uint8Array
  pair: RingPair
}

function emptySums(): LabSums {
  return { l: 0, a: 0, b: 0, ll: 0, aa: 0, bb: 0, count: 0 }
}

function addLab(sums: LabSums, value: Lab): void {
  sums.l += value.l
  sums.a += value.a
  sums.b += value.b
  sums.ll += value.l * value.l
  sums.aa += value.a * value.a
  sums.bb += value.b * value.b
  sums.count += 1
}

function finishStats(sums: LabSums): LabStats {
  const count = Math.max(1, sums.count)
  const mean = { l: sums.l / count, a: sums.a / count, b: sums.b / count }

  return {
    mean,
    sigma: {
      l: Math.sqrt(Math.max(0, sums.ll / count - mean.l * mean.l)),
      a: Math.sqrt(Math.max(0, sums.aa / count - mean.a * mean.a)),
      b: Math.sqrt(Math.max(0, sums.bb / count - mean.b * mean.b)),
    },
  }
}

function pixelLab(pixels: RgbaPixels, index: number): Lab {
  const offset = index * 4

  return rgbToLab([
    pixels.data[offset] ?? 0,
    pixels.data[offset + 1] ?? 0,
    pixels.data[offset + 2] ?? 0,
  ])
}

/**
 * Mean and sigma of both images on the ring outside one area.
 */
function ringPair(params: RingStatsParams): RingPair | null {
  const { reference, target, mask, ring } = params

  const referenceSums = emptySums()
  const targetSums = emptySums()

  for (const [index, value] of ring.entries()) {
    if (value === 0 || mask[index] !== 0) {
      continue
    }

    addLab(referenceSums, pixelLab(reference, index))
    addLab(targetSums, pixelLab(target, index))
  }

  if (referenceSums.count < MASK_COLOR_MATCH_MIN_RING_PX) {
    return null
  }

  return { reference: finishStats(referenceSums), target: finishStats(targetSums) }
}

/**
 * CIE76 distance between the area mean and the reference ring mean.
 * This is the number the transfer is supposed to shrink.
 */
export function areaRingDeltaE(params: ColorMatchMeasureParams): number {
  const { reference, target, mask } = params

  const ring = dilateMask({
    mask,
    width: reference.width,
    height: reference.height,
    radius: MASK_COLOR_MATCH_RING_PX,
  })

  const pair = ringPair({ reference, target, mask, ring })

  if (isNil(pair)) {
    return 0
  }

  const sums = emptySums()

  for (const [index, value] of mask.entries()) {
    if (value !== 0) {
      addLab(sums, pixelLab(target, index))
    }
  }

  if (sums.count === 0) {
    return 0
  }

  return deltaE76(finishStats(sums).mean, pair.reference.mean)
}

function transferChannel(params: TransferParams): number {
  const { value, meanRef, meanTarget, scale } = params
  const matched = meanRef + (value - meanTarget) * scale

  return value + MASK_COLOR_MATCH_STRENGTH * (matched - value)
}

function sigmaScale(referenceSigma: number, targetSigma: number): number {
  if (targetSigma < SIGMA_EPSILON) {
    return 1
  }

  return referenceSigma / targetSigma
}

function applyTransfer(params: ApplyTransferParams): void {
  const { target, mask, pair } = params

  const scale = {
    l: sigmaScale(pair.reference.sigma.l, pair.target.sigma.l),
    a: sigmaScale(pair.reference.sigma.a, pair.target.sigma.a),
    b: sigmaScale(pair.reference.sigma.b, pair.target.sigma.b),
  }

  for (const [index, value] of mask.entries()) {
    if (value === 0) {
      continue
    }

    const lab = pixelLab(target, index)

    const matched: Lab = {
      l: transferChannel({
        value: lab.l,
        meanRef: pair.reference.mean.l,
        meanTarget: pair.target.mean.l,
        scale: scale.l,
      }),
      a: transferChannel({
        value: lab.a,
        meanRef: pair.reference.mean.a,
        meanTarget: pair.target.mean.a,
        scale: scale.a,
      }),
      b: transferChannel({
        value: lab.b,
        meanRef: pair.reference.mean.b,
        meanTarget: pair.target.mean.b,
        scale: scale.b,
      }),
    }

    const [red, green, blue] = labToRgb(matched)
    const offset = index * 4

    target.data[offset] = red
    target.data[offset + 1] = green
    target.data[offset + 2] = blue
  }
}

/**
 * Reinhard transfer into one area from a 24 px ring outside it.
 * Skips the area when the ring is too small to carry a mean.
 */
export function matchColorInArea(params: ColorMatchParams): void {
  const { reference, target, mask } = params

  const ring = dilateMask({
    mask,
    width: target.width,
    height: target.height,
    radius: MASK_COLOR_MATCH_RING_PX,
  })

  const pair = ringPair({ reference, target, mask, ring })

  if (isNil(pair)) {
    return
  }

  applyTransfer({ target, mask, pair })
}
