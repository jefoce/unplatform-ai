import { isNil } from 'lodash-es'

import { glowGradientStops, maskGradientStops, type PendingMaskBand } from './pending-paint'
import {
  conicStopsForTone,
  glowBaseColor,
  paletteSignature,
  type PendingPalette,
  readPendingPalette,
} from './pending-palette'
import type { Tone } from './status-tone'

interface PendingImageSet {
  glow: string
  ring: string | null
  halo: string | null
}

export interface PendingImageMap {
  accent: PendingImageSet
  gray: PendingImageSet
  red: PendingImageSet
}

interface PendingBakeParams {
  width: number
  height: number
  dpr: number
}

interface PendingToneParams {
  tone: Tone
  width: number
  height: number
  dpr: number
  palette: PendingPalette
}

interface PendingRingParams {
  tone: Tone
  width: number
  height: number
  dpr: number
  palette: PendingPalette
  band: PendingMaskBand
}

interface PendingCanvasSize {
  width: number
  height: number
  dpr: number
}

interface PendingCanvas {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
}

const imageCache = new Map<string, PendingImageSet>()

function createCanvasContext(params: PendingCanvasSize): PendingCanvas | null {
  const { width, height, dpr } = params
  const canvas = document.createElement('canvas')

  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))

  const context = canvas.getContext('2d')

  if (isNil(context)) {
    return null
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0)

  return { canvas, context }
}

function bakeGlow(params: PendingToneParams): string | null {
  const { tone, width, height, dpr, palette } = params
  const stops = glowGradientStops({ tone, color: glowBaseColor(tone, palette) })

  if (isNil(stops)) {
    return null
  }

  const created = createCanvasContext({ width, height, dpr })

  if (isNil(created)) {
    return null
  }

  const { canvas, context } = created
  const centerX = width / 2
  const centerY = height / 2
  const radius = Math.min(width, height) / 2
  const gradient = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius)

  for (const stop of stops) {
    gradient.addColorStop(stop.offset, stop.color)
  }

  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)

  return canvas.toDataURL('image/png')
}

function bakeRing(params: PendingRingParams): string | null {
  const { tone, width, height, dpr, palette, band } = params
  const stops = conicStopsForTone(tone, palette)

  if (isNil(stops)) {
    return null
  }

  const created = createCanvasContext({ width, height, dpr })

  if (isNil(created)) {
    return null
  }

  const { canvas, context } = created
  const centerX = width / 2
  const centerY = height / 2
  const conic = context.createConicGradient(-Math.PI / 2, centerX, centerY)

  for (const stop of stops) {
    conic.addColorStop(stop.offset, stop.color)
  }

  context.fillStyle = conic
  context.fillRect(0, 0, width, height)

  const radius = Math.min(width, height) / 2
  const mask = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius)

  for (const stop of maskGradientStops({ band, radius })) {
    mask.addColorStop(stop.offset, `rgba(0, 0, 0, ${String(stop.alpha)})`)
  }

  context.globalCompositeOperation = 'destination-in'
  context.fillStyle = mask
  context.fillRect(0, 0, width, height)

  return canvas.toDataURL('image/png')
}

function bakeTone(params: PendingToneParams): PendingImageSet | null {
  const { tone, width, height, dpr, palette } = params
  const cacheKey = `${tone}:${String(width)}x${String(height)}@${String(dpr)}:${paletteSignature(palette)}`
  const cached = imageCache.get(cacheKey)

  if (!isNil(cached)) {
    return cached
  }

  const glow = bakeGlow(params)

  if (isNil(glow)) {
    return null
  }

  let ring: string | null = null
  let halo: string | null = null

  if (tone !== 'red') {
    ring = bakeRing({ ...params, band: 'ring' })
    halo = bakeRing({ ...params, band: 'halo' })
  }

  if (tone !== 'red' && (isNil(ring) || isNil(halo))) {
    return null
  }

  const images: PendingImageSet = { glow, ring, halo }

  imageCache.set(cacheKey, images)

  return images
}

/**
 * Draws the pending glow, ring and halo once per tone, size and DPR.
 */
export function bakePendingImages(params: PendingBakeParams): PendingImageMap | null {
  const { width, height, dpr } = params

  if (width <= 0 || height <= 0 || dpr <= 0) {
    return null
  }

  const palette = readPendingPalette()

  if (isNil(palette)) {
    return null
  }

  const accent = bakeTone({ tone: 'accent', width, height, dpr, palette })
  const gray = bakeTone({ tone: 'gray', width, height, dpr, palette })
  const red = bakeTone({ tone: 'red', width, height, dpr, palette })

  if (isNil(accent) || isNil(gray) || isNil(red)) {
    return null
  }

  return { accent, gray, red }
}
