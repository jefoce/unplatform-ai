import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_DOF } from '@/core/constants'

import type { BandWidthField } from './band-width'
import { type BlendAxis, blendAxis } from './blur-axis'
import { boxBlurRgb } from './blur-box'
import { hasGatedBlur } from './blur-gate'
import type { RgbaPixels } from './pixels'
import { byteAt, distanceAt, floatAt, intAt, uint16At } from './read-at'
import { type SharpnessField, softnessAtIndex } from './sharpness'

export interface BlurMatchParams {
  model: RgbaPixels
  alpha: Uint8Array
  sharpness: SharpnessField
  bandField?: BandWidthField | null
  distances?: Float64Array | null
}

export interface BlurMatchResult {
  model: RgbaPixels
  blurPx: number
  blurTiles: number
}

interface GateField {
  bandValues: Uint16Array
  distances: Float64Array
}

interface ApplyBlurParams {
  model: RgbaPixels
  alpha: Uint8Array
  strengths: Float32Array
  sharpness: SharpnessField
  blurred: Uint8Array
  bandValues: Uint16Array | null
  distances: Float64Array | null
  width: number
  xAxis: BlendAxis
  yAxis: BlendAxis
}

interface BlurRowParams {
  model: RgbaPixels
  alpha: Uint8Array
  strengths: Float32Array
  sharpness: SharpnessField
  blurred: Uint8Array
  out: Buffer
  gate: GateField | null
  width: number
  xAxis: BlendAxis
  yAxis: BlendAxis
  y: number
}

interface StrengthBuildParams {
  sharpness: SharpnessField
}

interface StrengthBuild {
  strengths: Float32Array
  blurTiles: number
}

interface BlurGateCheckParams {
  model: RgbaPixels
  alpha: Uint8Array
  strengths: Float32Array
  sharpness: SharpnessField
  bandField: BandWidthField | null
  distances: Float64Array | null
  xAxis: BlendAxis
  yAxis: BlendAxis
}

function applyBlurRow(params: BlurRowParams): void {
  const { model, alpha, strengths, sharpness, blurred, out, gate, width, xAxis, yAxis, y } = params
  const { box, columns } = sharpness
  const row = (box.top + y) * width
  const boxRow = y * box.width
  const topRow = intAt(yAxis.lower, y) * columns
  const bottomRow = intAt(yAxis.upper, y) * columns
  const fy = floatAt(yAxis.mix, y)
  const invY = 1 - fy

  for (let x = 0; x < box.width; x += 1) {
    const alphaIndex = row + box.left + x

    if (byteAt(alpha, alphaIndex) === 0) {
      continue
    }

    const boxIndex = boxRow + x

    if (
      !isNil(gate) &&
      distanceAt(gate.distances, boxIndex) >= uint16At(gate.bandValues, boxIndex)
    ) {
      continue
    }

    const x0 = intAt(xAxis.lower, x)
    const x1 = intAt(xAxis.upper, x)
    const fx = floatAt(xAxis.mix, x)
    const invX = 1 - fx
    const top = floatAt(strengths, topRow + x0) * invX + floatAt(strengths, topRow + x1) * fx

    const bottom =
      floatAt(strengths, bottomRow + x0) * invX + floatAt(strengths, bottomRow + x1) * fx

    const strength = top * invY + bottom * fy

    if (strength <= 0) {
      continue
    }

    const offset = alphaIndex * 4
    const blurOffset = boxIndex * 3

    for (let channel = 0; channel < 3; channel += 1) {
      const original = byteAt(model.data, offset + channel)
      const soft = byteAt(blurred, blurOffset + channel)

      out[offset + channel] = Math.round(original * (1 - strength) + soft * strength)
    }
  }
}

function applyBlur(params: ApplyBlurParams): RgbaPixels {
  const {
    model,
    alpha,
    strengths,
    sharpness,
    blurred,
    bandValues,
    distances,
    width,
    xAxis,
    yAxis,
  } = params

  const out = Buffer.from(model.data)
  let gate: GateField | null = null

  if (!isNil(bandValues) && !isNil(distances)) {
    gate = { bandValues, distances }
  }

  for (let y = 0; y < sharpness.box.height; y += 1) {
    applyBlurRow({
      model,
      alpha,
      strengths,
      sharpness,
      blurred,
      out,
      gate,
      width,
      xAxis,
      yAxis,
      y,
    })
  }

  return { data: out, width: model.width, height: model.height }
}

function hasBlurInBand(params: BlurGateCheckParams): boolean {
  const { model, alpha, strengths, sharpness, bandField, distances, xAxis, yAxis } = params

  if (isNil(bandField) || isNil(distances)) {
    return true
  }

  return hasGatedBlur({
    alpha,
    strengths,
    sharpness,
    bandValues: bandField.values,
    distances,
    width: model.width,
    xAxis,
    yAxis,
  })
}

function buildStrengths(params: StrengthBuildParams): StrengthBuild {
  const { sharpness } = params
  const tileCount = sharpness.columns * sharpness.rows
  const strengths = new Float32Array(tileCount)
  let blurTiles = 0

  for (let index = 0; index < tileCount; index += 1) {
    const softness = softnessAtIndex({ field: sharpness, index })

    if (softness <= 0) {
      continue
    }

    strengths[index] = softness
    blurTiles += 1
  }

  return { strengths, blurTiles }
}

/**
 * Softens the model output only where the source tiles are softer, before the
 * Natural border blend. Equal sharpness returns the model unchanged.
 */
export function blurModelToMatch(params: BlurMatchParams): BlurMatchResult {
  const { model, alpha, sharpness } = params
  const bandField = params.bandField ?? null
  const distances = params.distances ?? null
  const built = buildStrengths({ sharpness })

  if (built.blurTiles === 0) {
    return { model, blurPx: 0, blurTiles: 0 }
  }

  const { box, columns, rows, tilePx } = sharpness
  const xAxis = blendAxis({ span: box.width, tiles: columns, tilePx })
  const yAxis = blendAxis({ span: box.height, tiles: rows, tilePx })

  if (
    !hasBlurInBand({
      model,
      alpha,
      strengths: built.strengths,
      sharpness,
      bandField,
      distances,
      xAxis,
      yAxis,
    })
  ) {
    return { model, blurPx: 0, blurTiles: 0 }
  }

  const bandValues = bandField?.values ?? null
  const radius = MASK_DOF.blurPx
  const blurred = boxBlurRgb({ model, box, radius })

  const matched = applyBlur({
    model,
    alpha,
    strengths: built.strengths,
    sharpness,
    blurred,
    bandValues,
    distances,
    width: model.width,
    xAxis,
    yAxis,
  })

  return { model: matched, blurPx: radius, blurTiles: built.blurTiles }
}
