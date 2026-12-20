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

interface BlurLineParams {
  source: Float32Array
  output: Float32Array
  start: number
  step: number
  length: number
  radius: number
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

function blurLine(params: BlurLineParams): void {
  const { source, output, start, step, length, radius } = params
  const window = radius * 2 + 1

  for (let index = 0; index < length; index += 1) {
    let sum = 0

    for (let offset = -radius; offset <= radius; offset += 1) {
      let bounded = index + offset

      if (bounded < 0) {
        bounded = 0
      }

      if (bounded >= length) {
        bounded = length - 1
      }

      sum += source[start + bounded * step] ?? 0
    }

    output[start + index * step] = sum / window
  }
}

function blurPass(params: BlurPassParams): Float32Array {
  const { source, width, height, radius, isHorizontal } = params
  const output = new Float32Array(source.length)
  const lineCount = isHorizontal ? height : width
  const lineLength = isHorizontal ? width : height
  const lineStep = isHorizontal ? width : 1
  const sampleStep = isHorizontal ? 1 : width

  for (let line = 0; line < lineCount; line += 1) {
    blurLine({
      source,
      output,
      start: line * lineStep,
      step: sampleStep,
      length: lineLength,
      radius,
    })
  }

  return output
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

  return Uint8Array.from(vertical, (value) => {
    return Math.round(clamp(value, 0, 255))
  })
}
