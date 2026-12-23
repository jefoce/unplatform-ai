import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_TONE } from '@/core/constants'
import type { MaskToneState } from '@/core/mask/composite-report'

import { bandRowValues, bandValuesForBox, type BandWidthField } from './band-width'
import { boxBlurRgb } from './blur-box'
import { alphaSupportBox, maskBorderDistances, type SupportBox } from './border-distance'
import { bandSmoothstep } from './border-mix'
import type { RgbaPixels } from './pixels'
import { byteAt } from './read-at'

const readByte = byteAt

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

interface DimensionMatchParams {
  pixels: RgbaPixels
  width: number
  height: number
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
    distances = maskBorderDistances({ alpha, width, height, box })
  }

  return { box, distances, bandPx, bandField }
}

interface TonePixelParams {
  sourceBlurred: Uint8Array
  modelBlurred: Uint8Array
  out: Buffer
  blurOffset: number
  offset: number
  falloff: number
}

function applyTonePixel(params: TonePixelParams): void {
  const { sourceBlurred, modelBlurred, out, blurOffset, offset, falloff } = params

  for (let channel = 0; channel < 3; channel += 1) {
    const sourceValue = readByte(sourceBlurred, blurOffset + channel)
    const modelValue = readByte(modelBlurred, blurOffset + channel)
    const original = readByte(out, offset + channel)
    const delta = (sourceValue - modelValue) * MASK_TONE.strength * falloff
    const next = Math.round(original + delta)

    out[offset + channel] = Math.min(255, Math.max(0, next))
  }
}

interface ToneRowParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  bandPx: number
  bandField?: BandWidthField | null
  bandValues: Uint16Array | null
  sourceBlurred: Uint8Array
  modelBlurred: Uint8Array
  out: Buffer
  y: number
}

function applyToneRow(params: ToneRowParams): void {
  const {
    alpha,
    width,
    box,
    distances,
    bandPx,
    bandField,
    bandValues,
    sourceBlurred,
    modelBlurred,
    out,
    y,
  } = params

  const alphaRow = (box.top + y) * width + box.left
  const distanceRow = y * box.width
  const rowBand = bandRowValues({ values: bandValues, field: bandField, box, bandPx, y })

  for (let x = 0; x < box.width; x += 1) {
    const alphaIndex = alphaRow + x

    if (readByte(alpha, alphaIndex) === 0) {
      continue
    }

    const boxIndex = distanceRow + x
    const distance = distances[boxIndex] ?? 0

    if (!Number.isFinite(distance)) {
      continue
    }

    const localBandPx = rowBand[x] ?? bandPx

    if (distance >= localBandPx) {
      continue
    }

    const falloff = 1 - bandSmoothstep(distance, localBandPx)

    if (falloff <= 0) {
      continue
    }

    applyTonePixel({
      sourceBlurred,
      modelBlurred,
      out,
      blurOffset: boxIndex * 3,
      offset: alphaIndex * 4,
      falloff,
    })
  }
}

function applyToneBand(params: ToneBandParams): void {
  const { alpha, width, layout, sourceBlurred, modelBlurred, out } = params
  const { box, distances, bandPx, bandField } = layout
  const bandValues = bandValuesForBox({ field: bandField, box })

  for (let y = 0; y < box.height; y += 1) {
    applyToneRow({
      alpha,
      width,
      box,
      distances,
      bandPx,
      bandField,
      bandValues,
      sourceBlurred,
      modelBlurred,
      out,
      y,
    })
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
