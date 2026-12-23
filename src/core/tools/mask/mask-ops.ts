import { clamp } from 'lodash-es'

import { MASK_FEATHER_MAX_PX, MASK_GROW_MAX_PX } from '../../constants'

export interface MaskBuffer {
  mask: Uint8Array
  width: number
  height: number
}

export interface MaskRadiusParams extends MaskBuffer {
  px: number
}

interface MaskOffset {
  dx: number
  dy: number
}

interface MorphParams extends MaskRadiusParams {
  isGrow: boolean
}

interface MorphPixelParams extends MaskBuffer {
  x: number
  y: number
  offsets: MaskOffset[]
  isGrow: boolean
}

interface BlurPassParams {
  source: Float32Array
  width: number
  height: number
  radius: number
  isHorizontal: boolean
}

/**
 * Throws when the buffer length does not match its size.
 */
export function assertMaskSize(params: MaskBuffer): void {
  const { mask, width, height } = params

  if (width <= 0 || height <= 0) {
    throw new RangeError('Mask size must be positive')
  }

  if (mask.length !== width * height) {
    throw new RangeError('Mask buffer does not match its size')
  }
}

export function invertMask(mask: Uint8Array): Uint8Array {
  return Uint8Array.from(mask, (value) => {
    return 255 - value
  })
}

export function clearMask(mask: Uint8Array): Uint8Array {
  return new Uint8Array(mask.length)
}

/**
 * Returns the falloff width as a fraction of the brush radius.
 * Hardness 1 is zero width, hardness 0 spans the whole radius.
 */
export function hardnessFalloff(hardness: number): number {
  return 1 - clamp(hardness, 0, 1)
}

function radiusOf(px: number, max: number): number {
  if (!Number.isFinite(px) || px <= 0) {
    return 0
  }

  return Math.min(Math.floor(px), max)
}

function circularOffsets(radius: number): MaskOffset[] {
  const offsets: MaskOffset[] = []
  const limit = radius * radius

  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy <= limit) {
        offsets.push({ dx, dy })
      }
    }
  }

  return offsets
}

function morphPixel(params: MorphPixelParams): number {
  const { mask, width, height, x, y, offsets, isGrow } = params
  let best = 255

  if (isGrow) {
    best = 0
  }

  for (const offset of offsets) {
    const sampleX = x + offset.dx
    const sampleY = y + offset.dy
    const isOutside = sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height
    // Outside the canvas counts as empty, so shrink erodes a mask that touches the border.
    const inside = mask[sampleY * width + sampleX] ?? 0
    const value = isOutside ? 0 : inside

    if (isGrow) {
      best = Math.max(best, value)
    } else {
      best = Math.min(best, value)
    }
  }

  return best
}

function morph(params: MorphParams): Uint8Array {
  assertMaskSize(params)

  const { mask, width, height, isGrow } = params
  const radius = radiusOf(params.px, MASK_GROW_MAX_PX)
  const offsets = circularOffsets(radius)
  const output = new Uint8Array(mask.length)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      output[y * width + x] = morphPixel({ mask, width, height, x, y, offsets, isGrow })
    }
  }

  return output
}

export function growMask(params: MaskRadiusParams): Uint8Array {
  return morph({ ...params, isGrow: true })
}

export function shrinkMask(params: MaskRadiusParams): Uint8Array {
  return morph({ ...params, isGrow: false })
}

interface SeedColumnParams {
  source: Float32Array
  sums: Float64Array
  width: number
  height: number
  radius: number
}

interface ColumnRowParams {
  source: Float32Array
  sums: Float64Array
  output: Float32Array
  width: number
  height: number
  radius: number
  y: number
}

function blurHorizontal(params: BlurPassParams): Float32Array {
  const { source, width, height, radius } = params
  const output = new Float32Array(source.length)
  const window = radius * 2 + 1

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * width
    let sum = 0

    // Sliding sums stay exact in doubles because every term is a 24-bit float
    // below 256 and the window holds at most 25 of them.
    for (let offset = -radius; offset <= radius; offset += 1) {
      const bounded = Math.min(width - 1, Math.max(0, offset))

      sum += source[rowStart + bounded] ?? 0
    }

    for (let x = 0; x < width; x += 1) {
      output[rowStart + x] = sum / window

      const outIndex = Math.min(width - 1, Math.max(0, x - radius))
      const inIndex = Math.min(width - 1, Math.max(0, x + radius + 1))

      sum += (source[rowStart + inIndex] ?? 0) - (source[rowStart + outIndex] ?? 0)
    }
  }

  return output
}

function seedColumnSums(params: SeedColumnParams): void {
  const { source, sums, width, height, radius } = params

  for (let offset = -radius; offset <= radius; offset += 1) {
    const row = Math.min(height - 1, Math.max(0, offset))
    const rowStart = row * width

    for (let x = 0; x < width; x += 1) {
      sums[x] = (sums[x] ?? 0) + (source[rowStart + x] ?? 0)
    }
  }
}

function writeColumnRow(params: ColumnRowParams): void {
  const { source, sums, output, width, height, radius, y } = params
  const window = radius * 2 + 1
  const rowStart = y * width

  for (let x = 0; x < width; x += 1) {
    output[rowStart + x] = (sums[x] ?? 0) / window
  }

  const outRow = Math.min(height - 1, Math.max(0, y - radius)) * width
  const inRow = Math.min(height - 1, Math.max(0, y + radius + 1)) * width

  for (let x = 0; x < width; x += 1) {
    const delta = (source[inRow + x] ?? 0) - (source[outRow + x] ?? 0)

    sums[x] = (sums[x] ?? 0) + delta
  }
}

function blurVertical(params: BlurPassParams): Float32Array {
  const { source, width, height, radius } = params
  const output = new Float32Array(source.length)
  const sums = new Float64Array(width)

  seedColumnSums({ source, sums, width, height, radius })

  for (let y = 0; y < height; y += 1) {
    writeColumnRow({ source, sums, output, width, height, radius, y })
  }

  return output
}

function blurPass(params: BlurPassParams): Float32Array {
  if (params.isHorizontal) {
    return blurHorizontal(params)
  }

  return blurVertical(params)
}

/**
 * Separable box blur with clamped border samples.
 * A uniform mask stays uniform at every pixel.
 */
export function featherMask(params: MaskRadiusParams): Uint8Array {
  assertMaskSize(params)

  const { mask, width, height } = params
  const radius = radiusOf(params.px, MASK_FEATHER_MAX_PX)

  if (radius === 0) {
    return new Uint8Array(mask)
  }

  const source = Float32Array.from(mask)
  const horizontal = blurPass({ source, width, height, radius, isHorizontal: true })

  const vertical = blurPass({
    source: horizontal,
    width,
    height,
    radius,
    isHorizontal: false,
  })

  const out = new Uint8Array(vertical.length)
  let index = 0

  for (const raw of vertical) {
    let value = raw

    if (value < 0) {
      value = 0
    }

    if (value > 255) {
      value = 255
    }

    out[index] = Math.round(value)
    index += 1
  }

  return out
}
