import 'server-only'

import { isEmpty } from 'lodash-es'

import { MASK_GRAIN } from '@/core/constants'

import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

export interface TextureStats {
  noise: number
  sharpness: number
  count: number
}

interface StatsAccumulator {
  noiseSq: number
  sharpSum: number
  count: number
}

interface PixelStatsParams {
  data: Buffer
  width: number
  height: number
  x: number
  y: number
  accumulator: StatsAccumulator
}

interface RingTextureParams {
  source: RgbaPixels
  mask: Uint8Array
  width: number
  height: number
}

interface RingStatsParams extends RingTextureParams {
  outer: Uint8Array
  inner: Uint8Array
}

interface MaskTextureParams {
  pixels: RgbaPixels
  mask: Uint8Array
}

function lumaAt(data: Buffer, offset: number): number {
  return (
    0.2126 * (data[offset] ?? 0) +
    0.7152 * (data[offset + 1] ?? 0) +
    0.0722 * (data[offset + 2] ?? 0)
  )
}

function addPixelStats(params: PixelStatsParams): void {
  const { data, width, height, x, y, accumulator } = params

  if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1) {
    return
  }

  const row = y * width
  const center = lumaAt(data, (row + x) * 4)
  const left = lumaAt(data, (row + x - 1) * 4)
  const right = lumaAt(data, (row + x + 1) * 4)
  const up = lumaAt(data, (row - width + x) * 4)
  const down = lumaAt(data, (row + width + x) * 4)
  const residual = center - (left + right + up + down) / 4
  const gradientX = (right - left) / 2
  const gradientY = (down - up) / 2

  accumulator.noiseSq += residual * residual
  accumulator.sharpSum += Math.sqrt(gradientX * gradientX + gradientY * gradientY)
  accumulator.count += 1
}

function finishStats(accumulator: StatsAccumulator): TextureStats {
  if (accumulator.count === 0) {
    return { noise: 0, sharpness: 0, count: 0 }
  }

  return {
    noise: Math.sqrt(accumulator.noiseSq / accumulator.count),
    sharpness: accumulator.sharpSum / accumulator.count,
    count: accumulator.count,
  }
}

function ringStatsFrom(params: RingStatsParams): TextureStats {
  const { source, mask, width, height, outer, inner } = params
  const accumulator: StatsAccumulator = { noiseSq: 0, sharpSum: 0, count: 0 }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if ((outer[index] ?? 0) === 0 || (inner[index] ?? 0) > 0 || (mask[index] ?? 0) > 0) {
        continue
      }

      addPixelStats({ data: source.data, width, height, x, y, accumulator })
    }
  }

  return finishStats(accumulator)
}

/**
 * Noise RMS and mean gradient magnitude on the source ring 4 to 16 px
 * outside the mask band.
 */
export function measureRingTexture(params: RingTextureParams): TextureStats {
  const { mask, width, height } = params

  if (isEmpty(mask)) {
    return { noise: 0, sharpness: 0, count: 0 }
  }

  const outer = dilateMask({ mask, width, height, radius: MASK_GRAIN.ring })
  const inner = dilateMask({ mask, width, height, radius: MASK_GRAIN.gap })

  return ringStatsFrom({ ...params, outer, inner })
}

/**
 * Noise RMS and mean gradient magnitude on the opaque mask core of the model.
 */
export function measureMaskTexture(params: MaskTextureParams): TextureStats {
  const { pixels, mask } = params
  const { data, width, height } = pixels
  const accumulator: StatsAccumulator = { noiseSq: 0, sharpSum: 0, count: 0 }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if ((mask[index] ?? 0) !== 255) {
        continue
      }

      addPixelStats({ data, width, height, x, y, accumulator })
    }
  }

  return finishStats(accumulator)
}
