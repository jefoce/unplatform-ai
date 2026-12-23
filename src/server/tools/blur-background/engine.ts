import 'server-only'

import { clamp, isEmpty, isNil } from 'lodash-es'

import type { DepthMode } from '@/core/models/model-constants'

import { blurBuffer, mixCopyAt } from './blur-render'
import { bandGlowAlpha } from './focus-glow'
import { featherMask, portraitPixels, subjectFocusDepth } from './portrait'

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

/**
 * Depth distance from focus where the blur reaches its full radius.
 */
const DEPTH_FALLOFF = 0.35

export interface DepthMap {
  data: Float32Array
  width: number
  height: number
}

export interface DepthRange {
  min: number
  max: number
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
  subject?: DepthMap
  // Focus override, 0 nearest to 100 farthest.
  focus?: number
}

interface BlurRadiusParams {
  depth: Float32Array
  focus: number
  maxRadius: number
  subject?: Float32Array
  falloff?: number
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
  let min = Infinity
  let max = -Infinity

  for (const value of data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  return normalizeDepthRange(data, { min, max })
}

/**
 * Scales depth to 0..1 using a range computed across a whole clip.
 * A flat map becomes all zeros.
 */
export function normalizeDepthRange(data: Float32Array, range: DepthRange): Float32Array {
  const { min, max } = range
  const out = new Float32Array(data.length)

  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
    return out
  }

  const scale = 1 / (max - min)

  for (const [index, value] of data.entries()) {
    if (!Number.isFinite(value)) {
      out[index] = 0

      continue
    }

    out[index] = clamp((value - min) * scale, 0, 1)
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
  if (isEmpty(data)) {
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
 * Per-pixel blur radius, far from focus blurs most. The subject never blurs.
 */
export function blurRadii(params: BlurRadiusParams): Float32Array {
  const { depth, focus, maxRadius, subject } = params
  const falloff = Math.max(params.falloff ?? DEPTH_FALLOFF, Number.EPSILON)
  const focusAt = Math.fround(focus)
  const out = new Float32Array(depth.length)

  for (const [index, value] of depth.entries()) {
    const step = smoothstep({
      edge0: 0,
      edge1: falloff,
      value: Math.abs(value - focusAt),
    })

    const background = 1 - (subject?.[index] ?? 0)

    out[index] = maxRadius * step * background
  }

  return out
}

/**
 * Bilinear depth at the image size.
 */
export function resampleDepth(params: ResampleDepthParams): Float32Array {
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

export function focusValue(focus: number | undefined, fallback: number): number {
  if (isNil(focus)) {
    return fallback
  }

  // The panel slider runs 0 nearest to 100 farthest, depth runs 1 nearest.
  return 1 - clamp(focus, 0, 100) / 100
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

/**
 * Soft contour along the depth slab edges around the focus plane.
 */
export interface FocusBandParams {
  depth: DepthMap
  width: number
  height: number
  focus: number
}

export function focusBandPixels(params: FocusBandParams): Buffer {
  const { depth, width, height, focus } = params
  const fullDepth = resampleDepth({ depth, width, height })
  const band = new Uint8Array(width * height)
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const distance = Math.abs((fullDepth[index] ?? 0) - focus)

    if (distance <= DEPTH_FALLOFF) {
      band[index] = 1
    }
  }

  const glow = bandGlowAlpha({ band, width, height })

  for (let index = 0; index < width * height; index += 1) {
    const alpha = glow[index] ?? 0

    if (alpha === 0) {
      continue
    }

    out[index * 4] = 96
    out[index * 4 + 1] = 165
    out[index * 4 + 2] = 250
    out[index * 4 + 3] = alpha
  }

  return out
}

/**
 * With a subject mask the pixels run through normalized convolution. Without
 * one the whole frame uses the same six blur copies.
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
  const fullDepth = resampleDepth({ depth, width, height })

  if (!isNil(params.subject)) {
    const fullSubject = resampleDepth({ depth: params.subject, width, height })
    const feather = featherMask({ mask: fullSubject, width, height })
    const focus = focusValue(params.focus, subjectFocusDepth(fullDepth, fullSubject))
    const radii = blurRadii({ depth: fullDepth, focus, maxRadius, subject: feather })

    return portraitPixels({
      source: image.data,
      rgb,
      width,
      height,
      copies: BLUR_COPIES,
      maxRadius,
      feather,
      radii,
    })
  }

  const copies = await Promise.all(
    Array.from({ length: BLUR_COPIES }, (_, k) => {
      const radius = (maxRadius * k) / (BLUR_COPIES - 1)

      return blurBuffer({ data: rgb, width, height, channels: 3, sigma: radius / 2 })
    }),
  )

  const focus = focusValue(params.focus, focusDepth(fullDepth))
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
