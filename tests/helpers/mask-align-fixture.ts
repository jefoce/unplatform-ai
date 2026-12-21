import sharp from 'sharp'

import type { ModelAlignment } from '@/server/tools/mask/align-config'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

export const ALIGN_FIXTURE_WIDTH = 192

export const ALIGN_FIXTURE_HEIGHT = 160

export const ALIGN_FIXTURE_MASK = { left: 56, top: 48, right: 136, bottom: 112 }

interface ShiftedModelParams {
  source: RgbaPixels
  alignment: ModelAlignment
}

interface RingMismatchParams {
  source: RgbaPixels
  model: RgbaPixels
  radius: number
}

interface RingPixelParams {
  x: number
  y: number
  radius: number
}

interface SampleChannelParams {
  source: RgbaPixels
  x: number
  y: number
  channel: number
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

function hashNoise(x: number, y: number): number {
  let value = (x * 374761393 + y * 668265263) >>> 0

  value = ((value ^ (value >>> 13)) * 1274126177) >>> 0

  return (((value ^ (value >>> 16)) >>> 0) % 21) - 10
}

export function sourceTexture(): RgbaPixels {
  const data = Buffer.alloc(ALIGN_FIXTURE_WIDTH * ALIGN_FIXTURE_HEIGHT * 4)

  for (let y = 0; y < ALIGN_FIXTURE_HEIGHT; y += 1) {
    for (let x = 0; x < ALIGN_FIXTURE_WIDTH; x += 1) {
      const offset = (y * ALIGN_FIXTURE_WIDTH + x) * 4
      const waveX = Math.sin(x * 0.09)
      const waveY = Math.cos(y * 0.11)
      const noise = hashNoise(x, y)

      data[offset] = clampByte(130 + waveX * 52 + waveY * 26 + noise)
      data[offset + 1] = clampByte(120 + Math.cos(x * 0.07) * 38 + waveY * 42 + noise)
      data[offset + 2] = clampByte(110 + Math.sin((x + y) * 0.06) * 44 + noise)
      data[offset + 3] = 255
    }
  }

  return { data, width: ALIGN_FIXTURE_WIDTH, height: ALIGN_FIXTURE_HEIGHT }
}

export function maskArea(): Uint8Array {
  const area = new Uint8Array(ALIGN_FIXTURE_WIDTH * ALIGN_FIXTURE_HEIGHT)

  for (let y = ALIGN_FIXTURE_MASK.top; y < ALIGN_FIXTURE_MASK.bottom; y += 1) {
    for (let x = ALIGN_FIXTURE_MASK.left; x < ALIGN_FIXTURE_MASK.right; x += 1) {
      area[y * ALIGN_FIXTURE_WIDTH + x] = 255
    }
  }

  return area
}

function sampleChannel(params: SampleChannelParams): number {
  const { source, x, y, channel } = params
  const width = source.width
  const height = source.height
  const clampedX = Math.max(0, Math.min(width - 1, x))
  const clampedY = Math.max(0, Math.min(height - 1, y))
  const x0 = Math.floor(clampedX)
  const y0 = Math.floor(clampedY)
  const x1 = Math.min(x0 + 1, width - 1)
  const y1 = Math.min(y0 + 1, height - 1)
  const fx = clampedX - x0
  const fy = clampedY - y0
  const a = source.data[(y0 * width + x0) * 4 + channel] ?? 0
  const b = source.data[(y0 * width + x1) * 4 + channel] ?? 0
  const c = source.data[(y1 * width + x0) * 4 + channel] ?? 0
  const d = source.data[(y1 * width + x1) * 4 + channel] ?? 0

  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy
}

/**
 * Builds raw output displaced by the alignment, so model(q) matches source(p)
 * where q = center + scale * (p - center) + shift.
 */
export function shiftedModel(params: ShiftedModelParams): RgbaPixels {
  const { source, alignment } = params
  const { width, height } = source
  const data = Buffer.alloc(width * height * 4)
  const centerX = (width - 1) / 2
  const centerY = (height - 1) / 2

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = centerX + (x - centerX - alignment.shiftX) / alignment.scale
      const sourceY = centerY + (y - centerY - alignment.shiftY) / alignment.scale
      const offset = (y * width + x) * 4

      for (let channel = 0; channel < 4; channel += 1) {
        const value = sampleChannel({ source, x: sourceX, y: sourceY, channel })

        data[offset + channel] = clampByte(value)
      }
    }
  }

  return { data, width, height }
}

function isInsideMask(x: number, y: number): boolean {
  const { left, top, right, bottom } = ALIGN_FIXTURE_MASK

  return x >= left && x < right && y >= top && y < bottom
}

function isDeepInsideMask(params: RingPixelParams): boolean {
  const { x, y, radius } = params
  const { left, top, right, bottom } = ALIGN_FIXTURE_MASK

  return x >= left + radius && x < right - radius && y >= top + radius && y < bottom - radius
}

function isOutsideImage(x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= ALIGN_FIXTURE_WIDTH || y >= ALIGN_FIXTURE_HEIGHT
}

function isRingPixel(params: RingPixelParams): boolean {
  if (isDeepInsideMask(params)) {
    return false
  }

  if (isInsideMask(params.x, params.y)) {
    return true
  }

  return !isOutsideImage(params.x, params.y)
}

export function ringMismatch(params: RingMismatchParams): number {
  const { source, model, radius } = params
  const { left, top, right, bottom } = ALIGN_FIXTURE_MASK
  let total = 0
  let count = 0

  for (let y = top - radius; y < bottom + radius; y += 1) {
    for (let x = left - radius; x < right + radius; x += 1) {
      if (!isRingPixel({ x, y, radius })) {
        continue
      }

      const offset = (y * ALIGN_FIXTURE_WIDTH + x) * 4

      for (let channel = 0; channel < 3; channel += 1) {
        total += Math.abs(
          (source.data[offset + channel] ?? 0) - (model.data[offset + channel] ?? 0),
        )

        count += 1
      }
    }
  }

  if (count === 0) {
    return 0
  }

  return total / count
}

export async function rgbaPng(image: RgbaPixels): Promise<Buffer> {
  return sharp(image.data, {
    raw: { width: image.width, height: image.height, channels: 4 },
  })
    .png()
    .toBuffer()
}

export async function maskPng(): Promise<Buffer> {
  return sharp(Buffer.from(maskArea()), {
    raw: { width: ALIGN_FIXTURE_WIDTH, height: ALIGN_FIXTURE_HEIGHT, channels: 1 },
  })
    .png()
    .toBuffer()
}
