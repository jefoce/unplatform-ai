import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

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

interface MaskTextureParams {
  pixels: RgbaPixels
  mask: Uint8Array
}

interface MaskBoundsParams {
  mask: Uint8Array
  width: number
  height: number
}

interface BoundsParams extends MaskBoundsParams {
  value: number
}

interface Box {
  left: number
  top: number
  width: number
  height: number
}

interface LocalRingParams extends RingTextureParams {
  box: Box
  outer: Uint8Array
  inner: Uint8Array
  stride: number
}

const HALF_RES_PIXELS = 250_000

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

function boundsNonZero(params: MaskBoundsParams): Box | null {
  const { mask, width, height } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) === 0) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

function boundsForValue(params: BoundsParams): Box | null {
  const { mask, width, height, value } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) !== value) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

interface CropParams {
  mask: Uint8Array
  width: number
  box: Box
}

function cropMask(params: CropParams): Uint8Array {
  const { mask, width, box } = params
  const out = new Uint8Array(box.width * box.height)

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      out[y * box.width + x] = mask[(box.top + y) * width + box.left + x] ?? 0
    }
  }

  return out
}

function localRingStats(params: LocalRingParams): TextureStats {
  const { source, mask, width, height, box, outer, inner, stride } = params
  const { left, top } = box
  const accumulator: StatsAccumulator = { noiseSq: 0, sharpSum: 0, count: 0 }

  for (let y = 0; y < box.height; y += stride) {
    for (let x = 0; x < box.width; x += stride) {
      const index = y * box.width + x

      if ((outer[index] ?? 0) === 0 || (inner[index] ?? 0) > 0) {
        continue
      }

      if ((mask[(top + y) * width + left + x] ?? 0) > 0) {
        continue
      }

      addPixelStats({ data: source.data, width, height, x: left + x, y: top + y, accumulator })
    }
  }

  return finishStats(accumulator)
}

interface RingBoxParams {
  width: number
  height: number
  bounds: Box
  pad: number
}

function ringBox(params: RingBoxParams): Box {
  const { width, height, bounds, pad } = params
  const left = Math.max(0, bounds.left - pad)
  const top = Math.max(0, bounds.top - pad)
  const right = Math.min(width - 1, bounds.left + bounds.width - 1 + pad)
  const bottom = Math.min(height - 1, bounds.top + bounds.height - 1 + pad)

  return { left, top, width: right - left + 1, height: bottom - top + 1 }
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

  const bounds = boundsNonZero({ mask, width, height })

  if (isNil(bounds)) {
    return finishStats({ noiseSq: 0, sharpSum: 0, count: 0 })
  }

  const box = ringBox({ ...params, bounds, pad: MASK_GRAIN.ring + 1 })
  const cropped = cropMask({ mask, width, box })

  const outer = dilateMask({
    mask: cropped,
    width: box.width,
    height: box.height,
    radius: MASK_GRAIN.ring,
  })

  const inner = dilateMask({
    mask: cropped,
    width: box.width,
    height: box.height,
    radius: MASK_GRAIN.gap,
  })

  const stride = box.width * box.height > HALF_RES_PIXELS ? 2 : 1

  return localRingStats({ ...params, box, outer, inner, stride })
}

/**
 * Noise RMS and mean gradient magnitude on the opaque mask core of the model.
 */
export function measureMaskTexture(params: MaskTextureParams): TextureStats {
  const { pixels, mask } = params
  const { data, width, height } = pixels
  const bounds = boundsForValue({ mask, width, height, value: 255 })

  if (isNil(bounds)) {
    return finishStats({ noiseSq: 0, sharpSum: 0, count: 0 })
  }

  const accumulator: StatsAccumulator = { noiseSq: 0, sharpSum: 0, count: 0 }
  const stride = bounds.width * bounds.height > HALF_RES_PIXELS ? 2 : 1

  for (let y = 0; y < bounds.height; y += stride) {
    for (let x = 0; x < bounds.width; x += stride) {
      const globalX = bounds.left + x
      const globalY = bounds.top + y
      const index = globalY * width + globalX

      if ((mask[index] ?? 0) !== 255) {
        continue
      }

      addPixelStats({ data, width, height, x: globalX, y: globalY, accumulator })
    }
  }

  return finishStats(accumulator)
}
