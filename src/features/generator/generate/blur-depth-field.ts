'use client'

import { isNil } from 'lodash-es'

const GRID_STEP_PX = 12
const DOT_BAND = 0.06
const DOT_FADE = 0.35
const DOT_RADIUS_BAND = 1.5
const DOT_RADIUS_OUT = 0.75
const DOT_MIN_OPACITY = 0.15
const OPACITY_STEPS = 20
const TAU = Math.PI * 2

interface HexDotsParams {
  width: number
  height: number
  step: number
}

interface DepthDot {
  x: number
  y: number
}

interface DepthDotParams {
  depth: number
  plane: number
}

interface DepthDotLook {
  isAccent: boolean
  radius: number
  opacity: number
}

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

interface ContainedRectParams {
  image: HTMLImageElement
  width: number
  height: number
}

export interface FrameParams {
  canvas: HTMLCanvasElement
  image: HTMLImageElement
  plane: number
  accent: string
  shouldSweep: boolean
}

export interface SweepState {
  canvas: HTMLCanvasElement
  field: HTMLCanvasElement
  rect: Rect
  accent: string
  dpr: number
}

export interface SweepFrameParams extends SweepState {
  progress: number
}

/**
 * Hex grid dots inside a rectangle, offset by half a step on odd rows.
 */
export function hexDots(params: HexDotsParams): DepthDot[] {
  const { width, height, step } = params
  const rowStep = (step * Math.sqrt(3)) / 2
  const dots: DepthDot[] = []
  let row = 0

  for (let y = step / 2; y < height; y += rowStep) {
    let offset = 0

    if (row % 2 !== 0) {
      offset = step / 2
    }

    for (let x = step / 2 + offset; x < width; x += step) {
      dots.push({ x, y })
    }

    row += 1
  }

  return dots
}

/**
 * Dot look by distance from the focus plane. Inside the band it is accent and
 * opaque, outside it fades down to the floor.
 */
export function depthDotOf(params: DepthDotParams): DepthDotLook {
  const { depth, plane } = params
  const distance = Math.abs(depth - plane)

  if (distance <= DOT_BAND) {
    return { isAccent: true, radius: DOT_RADIUS_BAND, opacity: 1 }
  }

  return {
    isAccent: false,
    radius: DOT_RADIUS_OUT,
    opacity: Math.max(DOT_MIN_OPACITY, 1 - distance / DOT_FADE),
  }
}

export function planeOf(focus: number | null, focusDepth: number | null): number | null {
  if (!isNil(focus)) {
    return 1 - focus / 100
  }

  return focusDepth
}

export function accentOf(canvas: HTMLCanvasElement): string {
  const styles = getComputedStyle(canvas)
  const value = styles.getPropertyValue('--color-accent').trim()

  if (value !== '') {
    return value
  }

  // The token is set in the app, so fall back to the canvas text colour.
  return styles.color
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function containedRect(params: ContainedRectParams): Rect {
  const { image, width, height } = params
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const drawWidth = image.naturalWidth * scale
  const drawHeight = image.naturalHeight * scale

  return {
    left: (width - drawWidth) / 2,
    top: (height - drawHeight) / 2,
    width: drawWidth,
    height: drawHeight,
  }
}

function devicePixelRatioOf(): number {
  const value = window.devicePixelRatio

  if (value > 0) {
    return value
  }

  return 1
}

function depthSamples(image: HTMLImageElement): Uint8ClampedArray | null {
  const canvas = document.createElement('canvas')

  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')

  if (isNil(ctx)) {
    return null
  }

  ctx.drawImage(image, 0, 0)

  return ctx.getImageData(0, 0, canvas.width, canvas.height).data
}

function renderField(params: FrameParams): HTMLCanvasElement | null {
  const { canvas, image, plane, accent } = params
  const field = document.createElement('canvas')

  field.width = canvas.width
  field.height = canvas.height
  const ctx = field.getContext('2d')

  if (isNil(ctx) || image.naturalWidth <= 0) {
    return null
  }

  const samples = depthSamples(image)

  if (isNil(samples)) {
    return field
  }

  const dpr = devicePixelRatioOf()
  const rect = containedRect({ image, width: field.width, height: field.height })
  const dots = hexDots({ width: rect.width, height: rect.height, step: GRID_STEP_PX * dpr })
  const accentPath = new Path2D()
  const buckets = new Map<number, Path2D>()

  for (const dot of dots) {
    const px = rect.left + dot.x
    const py = rect.top + dot.y

    const sx = Math.min(
      image.naturalWidth - 1,
      Math.floor((dot.x / rect.width) * image.naturalWidth),
    )

    const sy = Math.min(
      image.naturalHeight - 1,
      Math.floor((dot.y / rect.height) * image.naturalHeight),
    )

    const depth = (samples[(sy * image.naturalWidth + sx) * 4] ?? 0) / 255
    const look = depthDotOf({ depth, plane })
    const radius = look.radius * dpr

    if (look.isAccent) {
      accentPath.moveTo(px + radius, py)
      accentPath.arc(px, py, radius, 0, TAU)

      continue
    }

    const key = Math.round(look.opacity * OPACITY_STEPS)
    let path = buckets.get(key)

    if (isNil(path)) {
      path = new Path2D()
      buckets.set(key, path)
    }

    path.rect(px - radius, py - radius, radius * 2, radius * 2)
  }

  ctx.fillStyle = accent
  ctx.fill(accentPath)
  ctx.fillStyle = getComputedStyle(canvas).color

  for (const [key, path] of buckets) {
    ctx.globalAlpha = key / OPACITY_STEPS
    ctx.fill(path)
  }

  ctx.globalAlpha = 1

  return field
}

export function clearFrame(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')

  if (isNil(ctx)) {
    return
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height)
}

export function paintFrame(params: FrameParams): SweepState | null {
  const { canvas, image, plane, accent, shouldSweep } = params
  const dpr = devicePixelRatioOf()
  const width = Math.max(1, Math.round(canvas.clientWidth * dpr))
  const height = Math.max(1, Math.round(canvas.clientHeight * dpr))

  if (canvas.width !== width) {
    canvas.width = width
  }

  if (canvas.height !== height) {
    canvas.height = height
  }

  const ctx = canvas.getContext('2d')
  const field = renderField({ canvas, image, plane, accent, shouldSweep })

  if (isNil(ctx) || isNil(field)) {
    return null
  }

  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(field, 0, 0)

  if (!shouldSweep) {
    return null
  }

  return { canvas, field, rect: containedRect({ image, width, height }), accent, dpr }
}

export function drawSweepFrame(params: SweepFrameParams): void {
  const { canvas, field, rect, accent, dpr, progress } = params
  const ctx = canvas.getContext('2d')

  if (isNil(ctx)) {
    return
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(field, 0, 0)

  const y = rect.top + rect.height * progress
  const halfBand = 16 * dpr
  const gradient = ctx.createLinearGradient(0, y - halfBand, 0, y + halfBand)

  gradient.addColorStop(0, 'transparent')
  gradient.addColorStop(0.5, accent)
  gradient.addColorStop(1, 'transparent')
  ctx.globalAlpha = 0.7
  ctx.fillStyle = gradient
  ctx.fillRect(rect.left, y - halfBand, rect.width, halfBand * 2)
  ctx.globalAlpha = 1
}
