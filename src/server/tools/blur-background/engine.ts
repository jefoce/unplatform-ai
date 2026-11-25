import 'server-only'

import sharp from 'sharp'

import type { DepthMode } from '@/core/models/model-types'

import { sharpQueue } from '../../media/sharp'

/**
 * Blur copies rendered once, then mixed per pixel.
 */
const BLUR_COPIES = 6

/**
 * Blur radius as a fraction of the long side at strength 100.
 */
const BLUR_RADIUS_FRACTION = 0.02

/**
 * Depth percentile that marks the in-focus subject.
 */
const DEPTH_FOCUS_PERCENTILE = 0.9

const SMOOTH_LOW = 0.05
const SMOOTH_HIGH = 0.5

export interface DepthMap {
  data: Float32Array
  width: number
  height: number
}

export interface RgbaImage {
  data: Buffer
  width: number
  height: number
}

interface MaxRadiusParams {
  strength: number
  longSide: number
}

interface BlurPixelsParams {
  image: RgbaImage
  depth: DepthMap
  strength: number
}

interface BlurRadiusParams {
  depth: Float32Array
  focus: number
  maxRadius: number
}

interface ResampleDepthParams {
  depth: DepthMap
  width: number
  height: number
}

/**
 * Scales depth to 0..1. A flat map becomes all zeros.
 */
export function normalizeDepth(data: Float32Array): Float32Array {
  const out = new Float32Array(data.length)
  let min = Infinity
  let max = -Infinity

  for (const value of data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  if (min === Infinity || max === min) {
    return out
  }

  const scale = 1 / (max - min)

  for (const [index, value] of data.entries()) {
    if (!Number.isFinite(value)) {
      out[index] = 0

      continue
    }

    out[index] = (value - min) * scale
  }

  return out
}

/**
 * Turns a depth map into near-is-1 values.
 * Inverse depth already reports near as high. Metric depth reports near as low.
 */
export function orientDepth(data: Float32Array, mode: DepthMode): Float32Array {
  if (mode === 'inverse') {
    return data
  }

  const out = new Float32Array(data.length)

  for (const [index, value] of data.entries()) {
    out[index] = 1 - value
  }

  return out
}

/**
 * Depth at the 90th percentile, the in-focus subject.
 */
export function focusDepth(data: Float32Array): number {
  if (data.length === 0) {
    return 0
  }

  const sorted = Float32Array.from(data)

  sorted.sort()

  const index = Math.min(
    sorted.length - 1,
    Math.floor(DEPTH_FOCUS_PERCENTILE * (sorted.length - 1)),
  )

  return sorted[index] ?? 0
}

/**
 * Largest blur radius in pixels for the slider and the image long side.
 */
function maxBlurRadius(params: MaxRadiusParams): number {
  const { strength, longSide } = params

  return (strength / 100) * BLUR_RADIUS_FRACTION * longSide
}

interface SmoothstepParams {
  edge0: number
  edge1: number
  value: number
}

function smoothstep(params: SmoothstepParams): number {
  const { edge0, edge1, value } = params
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))

  return t * t * (3 - 2 * t)
}

/**
 * Per-pixel blur radius, far from focus blurs most.
 */
export function blurRadii(params: BlurRadiusParams): Float32Array {
  const { depth, focus, maxRadius } = params
  const out = new Float32Array(depth.length)

  for (const [index, value] of depth.entries()) {
    const step = smoothstep({
      edge0: SMOOTH_LOW,
      edge1: SMOOTH_HIGH,
      value: Math.abs(value - focus),
    })

    out[index] = maxRadius * step
  }

  return out
}

/**
 * Bilinear depth at the image size.
 */
function resampleDepth(params: ResampleDepthParams): Float32Array {
  const { depth, width, height } = params
  const out = new Float32Array(width * height)

  for (let y = 0; y < height; y += 1) {
    const sy = ((y + 0.5) * depth.height) / height - 0.5

    for (let x = 0; x < width; x += 1) {
      const sx = ((x + 0.5) * depth.width) / width - 0.5

      out[y * width + x] = sampleBilinear({ depth, x: sx, y: sy })
    }
  }

  return out
}

interface SampleParams {
  depth: DepthMap
  x: number
  y: number
}

function sampleBilinear(params: SampleParams): number {
  const { depth, x, y } = params
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0

  const value = (px: number, py: number) => {
    const cx = Math.min(depth.width - 1, Math.max(0, px))
    const cy = Math.min(depth.height - 1, Math.max(0, py))

    return depth.data[cy * depth.width + cx] ?? 0
  }

  const top = value(x0, y0) * (1 - fx) + value(x0 + 1, y0) * fx
  const bottom = value(x0, y0 + 1) * (1 - fx) + value(x0 + 1, y0 + 1) * fx

  return top * (1 - fy) + bottom * fy
}

function rgbOf(image: RgbaImage): Buffer {
  const out = Buffer.alloc(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    out[index * 3] = image.data[index * 4] ?? 0
    out[index * 3 + 1] = image.data[index * 4 + 1] ?? 0
    out[index * 3 + 2] = image.data[index * 4 + 2] ?? 0
  }

  return out
}

interface BlurCopyParams {
  rgb: Buffer
  width: number
  height: number
  sigma: number
}

function blurredCopy(params: BlurCopyParams): Promise<Buffer> {
  const { rgb, width, height, sigma } = params

  if (sigma < 0.3) {
    return Promise.resolve(Buffer.from(rgb))
  }

  return sharpQueue.run(() => {
    return sharp(rgb, { raw: { width, height, channels: 3 } })
      .blur(sigma)
      .raw()
      .toBuffer()
  })
}

interface MixComponentParams {
  lower: number
  upper: number
  frac: number
}

function mixComponent(params: MixComponentParams): number {
  const { lower, upper, frac } = params

  return Math.max(0, Math.min(255, Math.round(lower * (1 - frac) + upper * frac)))
}

type RgbChannels = [number, number, number]

interface MixCopyParams {
  copies: readonly Buffer[]
  fallback: Buffer
  index: number
  position: number
}

function mixCopyAt(params: MixCopyParams): RgbChannels {
  const { copies, fallback, index, position } = params
  const lower = Math.floor(position)
  const upper = Math.min(BLUR_COPIES - 1, lower + 1)
  const frac = position - lower
  const lowerCopy = copies[lower] ?? fallback
  const upperCopy = copies[upper] ?? fallback
  const pixel: RgbChannels = [0, 0, 0]

  for (const channel of [0, 1, 2]) {
    pixel[channel] = mixComponent({
      lower: lowerCopy[index * 3 + channel] ?? 0,
      upper: upperCopy[index * 3 + channel] ?? 0,
      frac,
    })
  }

  return pixel
}

/**
 * Mixes the blurred copies by per-pixel radius. Alpha comes from the source.
 */
export async function blurPixels(params: BlurPixelsParams): Promise<Buffer> {
  const { image, depth, strength } = params
  const { width, height } = image
  const longSide = Math.max(width, height)
  const maxRadius = maxBlurRadius({ strength, longSide })

  if (strength === 0 || maxRadius === 0) {
    return Buffer.from(image.data)
  }

  const rgb = rgbOf(image)

  const copies = await Promise.all(
    Array.from({ length: BLUR_COPIES }, (_, k) => {
      const radius = (maxRadius * k) / (BLUR_COPIES - 1)

      return blurredCopy({ rgb, width, height, sigma: radius / 2 })
    }),
  )

  const fullDepth = resampleDepth({ depth, width, height })
  const focus = focusDepth(fullDepth)
  const radii = blurRadii({ depth: fullDepth, focus, maxRadius })
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const position = ((radii[index] ?? 0) / maxRadius) * (BLUR_COPIES - 1)
    const pixel = mixCopyAt({ copies, fallback: rgb, index, position })

    out[index * 4] = pixel[0]
    out[index * 4 + 1] = pixel[1]
    out[index * 4 + 2] = pixel[2]
    out[index * 4 + 3] = image.data[index * 4 + 3] ?? 255
  }

  return out
}
