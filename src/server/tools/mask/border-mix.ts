import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_BAND } from '@/core/constants'

import { bandWidthAt, type BandWidthField } from './band-width'
import { alphaSupportBox, maskBorderDistances, type SupportBox } from './border-distance'
import type { RgbaPixels } from './pixels'

export interface MaskBorderBandPxParams {
  shortSide: number
  marginPx: number
}

export interface MaskBorderRegionShortSideParams {
  alpha: Uint8Array
  width: number
  height: number
}

export interface MixMaskBorderParams {
  source: RgbaPixels
  base: Buffer
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  bandField?: BandWidthField | null
  box?: SupportBox | null
  distances?: Float64Array | null
}

interface MixSizeParams {
  width: number
  height: number
  bandPx: number
}

interface MixRowParams {
  source: RgbaPixels
  base: Buffer
  out: Buffer
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  y: number
  bandPx: number
  bandField?: BandWidthField | null
}

interface MixPixelParams {
  source: RgbaPixels
  base: Buffer
  out: Buffer
  offset: number
  weight: number
}

/**
 * Short side of the composited region support, used by the border band.
 * Callers pass the change-aware guide region or the feathered plane alpha,
 * never the hard mask box.
 */
export function maskBorderRegionShortSide(params: MaskBorderRegionShortSideParams): number {
  const { alpha, width, height } = params
  const box = alphaSupportBox({ alpha, width, height })

  if (isNil(box)) {
    return 0
  }

  return Math.min(box.width, box.height)
}

/**
 * Band width inside the alpha support: short-side ratio, floor and margin cap.
 */
export function maskBorderBandPx(params: MaskBorderBandPxParams): number {
  const { shortSide, marginPx } = params

  if (!Number.isFinite(shortSide) || !Number.isFinite(marginPx)) {
    return 0
  }

  if (shortSide <= 0 || marginPx <= 0) {
    return 0
  }

  const ratioPx = Math.round(shortSide * MASK_BAND.ratio)
  const cap = Math.min(shortSide, Math.max(MASK_BAND.minPx, ratioPx))

  return Math.max(1, Math.min(Math.round(marginPx), cap))
}

export function bandSmoothstep(distance: number, bandPx: number): number {
  let t = (distance - 1) / (bandPx - 1)

  if (t < 0) {
    t = 0
  }

  if (t > 1) {
    t = 1
  }

  return t * t * (3 - 2 * t)
}

function smoothstepWeight(distance: number, bandPx: number): number {
  return Math.round(bandSmoothstep(distance, bandPx) * 255)
}

function mixPixel(params: MixPixelParams): void {
  const { source, base, out, offset, weight } = params
  const inverse = 255 - weight

  for (let channel = 0; channel < 3; channel += 1) {
    const sourceValue = source.data[offset + channel] ?? 0
    const baseValue = base[offset + channel] ?? 0

    out[offset + channel] = Math.round((sourceValue * inverse + baseValue * weight) / 255)
  }
}

function mixRow(params: MixRowParams): void {
  const { source, base, out, alpha, width, box, distances, y, bandPx, bandField } = params
  const alphaRow = (box.top + y) * width + box.left
  const distanceRow = y * box.width

  for (let x = 0; x < box.width; x += 1) {
    const alphaIndex = alphaRow + x

    if ((alpha[alphaIndex] ?? 0) === 0) {
      continue
    }

    const distance = distances[distanceRow + x] ?? 0

    const localBandPx = bandWidthAt({
      field: bandField,
      x: box.left + x,
      y: box.top + y,
      fallbackPx: bandPx,
    })

    if (!Number.isFinite(distance) || distance >= localBandPx) {
      continue
    }

    mixPixel({
      source,
      base,
      out,
      offset: alphaIndex * 4,
      weight: smoothstepWeight(distance, localBandPx),
    })
  }
}

function hasUsableSize(params: MixSizeParams): boolean {
  const { width, height, bandPx } = params

  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(bandPx)) {
    return false
  }

  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return false
  }

  if (width <= 0 || height <= 0) {
    return false
  }

  return bandPx > 1
}

function hasUsableBuffers(params: MixMaskBorderParams): boolean {
  const { source, base, alpha, width, height } = params
  const pixelCount = width * height

  return (
    alpha.length >= pixelCount &&
    base.length >= pixelCount * 4 &&
    source.data.length >= pixelCount * 4
  )
}

/**
 * Mixes source pixels into the inward border of the alpha support while the
 * interior keeps the Simple composite exactly.
 */
export function mixMaskBorder(params: MixMaskBorderParams): Buffer {
  const { source, base, alpha, width, height, bandPx, bandField } = params
  const out = Buffer.from(base)
  const size = { width, height, bandPx }

  if (!hasUsableSize(size) || !hasUsableBuffers(params)) {
    return out
  }

  let box = params.box ?? null

  if (isNil(box)) {
    box = alphaSupportBox({ alpha, width, height })
  }

  if (isNil(box)) {
    return out
  }

  let distances = params.distances ?? null

  if (isNil(distances)) {
    distances = maskBorderDistances({ alpha, width, height, box })
  }

  for (let y = 0; y < box.height; y += 1) {
    mixRow({
      source,
      base,
      out,
      alpha,
      width,
      box,
      distances,
      y,
      bandPx,
      bandField,
    })
  }

  return out
}
