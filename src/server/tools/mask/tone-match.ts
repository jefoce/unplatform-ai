import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { MASK_TONE } from '@/core/constants'
import type { MaskToneState } from '@/core/mask/composite-report'

import { bandWidthAt, type BandWidthField } from './band-width'
import { boxBlurRgb } from './blur-box'
import { alphaSupportBox, maskBorderDistances, type SupportBox } from './border-distance'
import { bandSmoothstep } from './border-mix'
import type { RgbaPixels } from './pixels'

export interface MatchBandToneParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  bandField?: BandWidthField | null
  box?: SupportBox | null
  distances?: Float64Array | null
}

export interface MatchBandToneResult {
  model: RgbaPixels
  tone: MaskToneState
}

interface ToneLayout {
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
}

interface ToneLayoutParams {
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  bandField?: BandWidthField | null
  box?: SupportBox | null
  distances?: Float64Array | null
}

interface TonePixelParams {
  sourceBlurred: Uint8Array
  modelBlurred: Uint8Array
  out: Buffer
  boxIndex: number
  alphaIndex: number
  falloff: number
}

interface DimensionMatchParams {
  pixels: RgbaPixels
  width: number
  height: number
}

interface FalloffParams {
  alpha: Uint8Array
  width: number
  layout: ToneLayout
  x: number
  y: number
}

interface ToneRowParams {
  alpha: Uint8Array
  width: number
  layout: ToneLayout
  sourceBlurred: Uint8Array
  modelBlurred: Uint8Array
  out: Buffer
  y: number
}

interface ToneBandParams {
  alpha: Uint8Array
  width: number
  layout: ToneLayout
  sourceBlurred: Uint8Array
  modelBlurred: Uint8Array
  out: Buffer
}

function matchesDimensions(params: DimensionMatchParams): boolean {
  const { pixels, width, height } = params

  return pixels.width === width && pixels.height === height
}

function hasUsableSide(width: number, height: number): boolean {
  if (!Number.isInteger(width) || width <= 0) {
    return false
  }

  return Number.isInteger(height) && height > 0
}

function hasUsableBuffers(params: MatchBandToneParams): boolean {
  const { source, model, alpha, width, height } = params

  const isSourceSized = matchesDimensions({ pixels: source, width, height })
  const isModelSized = matchesDimensions({ pixels: model, width, height })

  if (!isSourceSized || !isModelSized) {
    return false
  }

  const pixels = width * height

  if (alpha.length < pixels) {
    return false
  }

  return source.data.length >= pixels * 4 && model.data.length >= pixels * 4
}

function hasUsableSize(params: MatchBandToneParams): boolean {
  const { width, height, bandPx } = params

  if (!hasUsableSide(width, height)) {
    return false
  }

  if (!Number.isFinite(bandPx) || bandPx <= 1) {
    return false
  }

  return hasUsableBuffers(params)
}

function resolveLayout(params: ToneLayoutParams): ToneLayout | null {
  const { alpha, width, height, bandPx, bandField } = params
  let box = params.box ?? null

  if (isNil(box)) {
    box = alphaSupportBox({ alpha, width, height })
  }

  if (isNil(box)) {
    return null
  }

  let distances = params.distances ?? null

  if (isNil(distances)) {
    distances = maskBorderDistances({ alpha, width, box })
  }

  return { box, distances, bandPx, bandField }
}

function bandFalloffAt(params: FalloffParams): number {
  const { alpha, width, layout, x, y } = params
  const { box, distances, bandPx, bandField } = layout
  const alphaIndex = (box.top + y) * width + box.left + x

  if ((alpha[alphaIndex] ?? 0) === 0) {
    return 0
  }

  const distance = distances[y * box.width + x] ?? 0

  if (!Number.isFinite(distance)) {
    return 0
  }

  const localBandPx = bandWidthAt({
    field: bandField,
    x: box.left + x,
    y: box.top + y,
    fallbackPx: bandPx,
  })

  if (distance >= localBandPx) {
    return 0
  }

  return 1 - bandSmoothstep(distance, localBandPx)
}

function applyTonePixel(params: TonePixelParams): void {
  const { sourceBlurred, modelBlurred, out, boxIndex, alphaIndex, falloff } = params
  const blurOffset = boxIndex * 3
  const offset = alphaIndex * 4

  for (let channel = 0; channel < 3; channel += 1) {
    const sourceValue = sourceBlurred[blurOffset + channel] ?? 0
    const modelValue = modelBlurred[blurOffset + channel] ?? 0
    const original = out[offset + channel] ?? 0
    const delta = (sourceValue - modelValue) * MASK_TONE.strength * falloff

    out[offset + channel] = clamp(Math.round(original + delta), 0, 255)
  }
}

function applyToneRow(params: ToneRowParams): void {
  const { alpha, width, layout, sourceBlurred, modelBlurred, out, y } = params
  const { box } = layout
  const alphaRow = (box.top + y) * width + box.left
  const distanceRow = y * box.width

  for (let x = 0; x < box.width; x += 1) {
    const falloff = bandFalloffAt({ alpha, width, layout, x, y })

    if (falloff <= 0) {
      continue
    }

    applyTonePixel({
      sourceBlurred,
      modelBlurred,
      out,
      boxIndex: distanceRow + x,
      alphaIndex: alphaRow + x,
      falloff,
    })
  }
}

function applyToneBand(params: ToneBandParams): void {
  const { layout } = params

  for (let y = 0; y < layout.box.height; y += 1) {
    applyToneRow({ ...params, y })
  }
}

/**
 * Matches the model low-frequency tone to the source inside the Natural border
 * band. The blurred difference applies to the model only, with a smooth
 * falloff toward the band interior.
 */
export function matchBandTone(params: MatchBandToneParams): MatchBandToneResult {
  const { source, model, alpha, width, height, bandPx, bandField } = params

  if (!hasUsableSize(params)) {
    return { model, tone: 'none' }
  }

  const layout = resolveLayout({
    alpha,
    width,
    height,
    bandPx,
    bandField,
    box: params.box,
    distances: params.distances,
  })

  if (isNil(layout)) {
    return { model, tone: 'none' }
  }

  const sourceBlurred = boxBlurRgb({ model: source, box: layout.box, radius: MASK_TONE.blurPx })
  const modelBlurred = boxBlurRgb({ model, box: layout.box, radius: MASK_TONE.blurPx })
  const out = Buffer.from(model.data)

  applyToneBand({
    alpha,
    width,
    layout,
    sourceBlurred,
    modelBlurred,
    out,
  })

  return {
    model: { data: out, width: model.width, height: model.height },
    tone: 'matched',
  }
}
