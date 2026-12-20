import 'server-only'

import { clamp, isEmpty, isNil } from 'lodash-es'

import { MASK_GRAIN } from '@/core/constants'
import type { MaskCompositeGrain, MaskGrainSkipReason } from '@/core/mask/composite-report'

import { measureMaskTexture, measureRingTexture, type TextureStats } from './grain-metrics'
import type { RgbaPixels } from './pixels'

export interface GrainMatchParams {
  source: RgbaPixels
  model: RgbaPixels
  mask: Uint8Array
  seed: number
}

export const MASK_GRAIN_SEED = 1

interface PixelBounds {
  left: number
  top: number
  right: number
  bottom: number
}

interface MaskSupport extends PixelBounds {
  count: number
}

interface MaskSupportParams {
  mask: Uint8Array
  width: number
  height: number
}

interface ApplyParams {
  model: RgbaPixels
  mask: Uint8Array
  bounds: PixelBounds
  amount: number
}

interface ApplyGrainParams {
  model: RgbaPixels
  mask: Uint8Array
  bounds: PixelBounds
  seed: number
  sigma: number
}

interface BlurParams {
  data: Buffer
  width: number
  height: number
  x: number
  y: number
  channel: number
}

interface SharpenAmountParams {
  sourceSharpness: number
  modelSharpness: number
}

interface GrainReportParams {
  isMatched: boolean
  skipReason?: MaskGrainSkipReason
  ring: TextureStats
  core: TextureStats
  grainSigma: number
  sharpenAmount: number
}

/** White noise sigma maps to 0.65x residual RMS in the 4-neighbor kernel. */
const GRAIN_RESIDUAL_TO_SIGMA = 1.55

/** Unsharp amount maps 1:1 to the measured relative sharpness gap. */
const SHARPEN_GAIN = 1
const EMPTY_STATS: TextureStats = { noise: 0, sharpness: 0, count: 0 }

function roundThreeDecimals(value: number): number {
  return Math.round(value * 1000) / 1000
}

function noiseSampler(seed: number): (x: number, y: number) => number {
  return (x, y) => {
    let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041)

    hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
    hash = hash ^ (hash >>> 16)

    return ((hash >>> 0) / 4294967295) * 2 - 1
  }
}

function maskSupport(params: MaskSupportParams): MaskSupport {
  const { mask, width, height } = params
  let count = 0
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) <= 0) {
        continue
      }

      count += 1
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  return { count, left, top, right, bottom }
}

function toGrainReport(params: GrainReportParams): MaskCompositeGrain {
  const { isMatched, skipReason, ring, core, grainSigma, sharpenAmount } = params

  const report: MaskCompositeGrain = {
    isMatched,
    sourceNoise: roundThreeDecimals(ring.noise),
    sourceSharpness: roundThreeDecimals(ring.sharpness),
    modelNoise: roundThreeDecimals(core.noise),
    modelSharpness: roundThreeDecimals(core.sharpness),
    grainSigma: roundThreeDecimals(grainSigma),
    sharpenAmount: roundThreeDecimals(sharpenAmount),
  }

  if (!isNil(skipReason)) {
    report.skipReason = skipReason
  }

  return report
}

function blurredChannel(params: BlurParams): number {
  const { data, width, height, x, y, channel } = params
  const xm = Math.max(0, x - 1)
  const xp = Math.min(width - 1, x + 1)
  const ym = Math.max(0, y - 1)
  const yp = Math.min(height - 1, y + 1)
  const center = data[(y * width + x) * 4 + channel] ?? 0
  const left = data[(y * width + xm) * 4 + channel] ?? 0
  const right = data[(y * width + xp) * 4 + channel] ?? 0
  const up = data[(ym * width + x) * 4 + channel] ?? 0
  const down = data[(yp * width + x) * 4 + channel] ?? 0

  return (center * 4 + left + right + up + down) / 8
}

function applySharpen(params: ApplyParams): void {
  const { model, mask, bounds, amount } = params

  if (Math.abs(amount) < 0.001) {
    return
  }

  const original = Buffer.from(model.data)
  const { width, height, data } = model

  const isInside = (index: number): boolean => {
    return (mask[index] ?? 0) > 0 && (data[index * 4 + 3] ?? 255) > 0
  }

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const index = y * width + x

      if (!isInside(index)) {
        continue
      }

      const offset = index * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const value = original[offset + channel] ?? 0
        const blur = blurredChannel({ data: original, width, height, x, y, channel })
        const next = value + amount * (value - blur)

        data[offset + channel] = clamp(Math.round(next), 0, 255)
      }
    }
  }
}

function applyGrain(params: ApplyGrainParams): void {
  const { model, mask, bounds, seed, sigma } = params

  if (sigma < 0.001) {
    return
  }

  const { width, data } = model
  const sample = noiseSampler(seed)

  const isInside = (index: number): boolean => {
    return (mask[index] ?? 0) > 0 && (data[index * 4 + 3] ?? 255) > 0
  }

  const indices: number[] = []

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const index = y * width + x

      if (isInside(index)) {
        indices.push(index)
      }
    }
  }

  if (isEmpty(indices)) {
    return
  }

  let noiseSum = 0

  for (const index of indices) {
    noiseSum += sample(index % width, Math.floor(index / width))
  }

  const mean = noiseSum / indices.length

  for (const index of indices) {
    const add = Math.round(sigma * (sample(index % width, Math.floor(index / width)) - mean))
    const offset = index * 4

    for (let channel = 0; channel < 3; channel += 1) {
      data[offset + channel] = clamp((data[offset + channel] ?? 0) + add, 0, 255)
    }
  }
}

function sharpenAmountFor(params: SharpenAmountParams): number {
  const { sourceSharpness, modelSharpness } = params
  const gap = sourceSharpness - modelSharpness

  if (gap > 0) {
    return clamp((gap / Math.max(sourceSharpness, 1)) * SHARPEN_GAIN, 0, MASK_GRAIN.sharpen)
  }

  if (gap < 0) {
    return clamp((gap / Math.max(modelSharpness, 1)) * SHARPEN_GAIN, -MASK_GRAIN.sharpen, 0)
  }

  return 0
}

/**
 * Match source grain and high-frequency energy inside the mask before the
 * band blend. Clean or tiny masks are left untouched.
 */
export function matchMaskGrain(params: GrainMatchParams): MaskCompositeGrain {
  const { source, model, mask, seed } = params
  const bounds = maskSupport({ mask, width: source.width, height: source.height })

  if (bounds.count < MASK_GRAIN.min) {
    return toGrainReport({
      isMatched: false,
      skipReason: 'tiny-mask',
      ring: EMPTY_STATS,
      core: EMPTY_STATS,
      grainSigma: 0,
      sharpenAmount: 0,
    })
  }

  const ring = measureRingTexture({ source, mask, width: source.width, height: source.height })
  const core = measureMaskTexture({ pixels: model, mask })

  if (ring.count === 0 || (ring.noise < MASK_GRAIN.noise && core.noise < MASK_GRAIN.noise)) {
    let skipReason: MaskGrainSkipReason = 'clean-source'

    if (ring.count === 0) {
      skipReason = 'no-ring'
    }

    return toGrainReport({
      isMatched: false,
      skipReason,
      ring,
      core,
      grainSigma: 0,
      sharpenAmount: 0,
    })
  }

  const grainGap = Math.max(0, ring.noise - core.noise)

  const grainSigma = clamp(grainGap * GRAIN_RESIDUAL_TO_SIGMA, 0, ring.noise * MASK_GRAIN.max)

  const sharpenAmount = sharpenAmountFor({
    sourceSharpness: ring.sharpness,
    modelSharpness: core.sharpness,
  })

  applySharpen({ model, mask, bounds, amount: sharpenAmount })
  applyGrain({ model, mask, bounds, seed, sigma: grainSigma })

  return toGrainReport({
    isMatched: true,
    ring,
    core,
    grainSigma,
    sharpenAmount,
  })
}
