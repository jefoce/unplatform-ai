import 'server-only'

import { isNil, isUndefined } from 'lodash-es'

import type { BandWidthField } from './band-width'
import { alphaSupportBox, maskBorderDistances, type SupportBox } from './border-distance'
import { mixMaskBorder } from './border-mix'
import type { RgbaPixels } from './pixels'
import { seamWeights } from './seam-feather'
import { solveSeamGrid } from './seam-grid'

interface StructureSeamWeightsParams {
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

export interface StructureSeamWeights {
  box: SupportBox
  weights: Uint8Array
}

interface MixMaskBorderSeamParams extends StructureSeamWeightsParams {
  base: Buffer
  seam?: StructureSeamWeights | null
}

interface SizeParams {
  width: number
  height: number
  bandPx: number
}

interface BufferParams extends StructureSeamWeightsParams {
  buffer: Buffer
}

interface MixFieldParams {
  source: RgbaPixels
  base: Buffer
  out: Buffer
  alpha: Uint8Array
  weights: Uint8Array
  width: number
  box: SupportBox
}

interface MixPixelParams {
  source: RgbaPixels
  base: Buffer
  out: Buffer
  offset: number
  weight: number
}

function hasUsableSize(params: SizeParams): boolean {
  const { width, height, bandPx } = params

  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(bandPx)) {
    return false
  }

  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return false
  }

  return width > 0 && height > 0 && bandPx > 1
}

function hasUsableBuffers(params: BufferParams): boolean {
  const { source, model, alpha, buffer, width, height } = params
  const bytes = width * height * 4

  return (
    alpha.length >= width * height &&
    source.data.length >= bytes &&
    model.data.length >= bytes &&
    buffer.length >= bytes
  )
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

function applyWeights(params: MixFieldParams): void {
  const { source, base, out, alpha, weights, width, box } = params

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const boxIndex = y * box.width + x
      const alphaIndex = (box.top + y) * width + box.left + x
      const weight = weights[boxIndex] ?? 0

      if (weight === 255 || (alpha[alphaIndex] ?? 0) === 0) {
        continue
      }

      mixPixel({
        source,
        base,
        out,
        offset: alphaIndex * 4,
        weight,
      })
    }
  }
}

/**
 * Builds the structure-aware border seam weights for the Natural path.
 * Returns null when the band cannot host a min-cut graph.
 */
export function structureSeamWeights(
  params: StructureSeamWeightsParams,
): StructureSeamWeights | null {
  const { source, model, alpha, width, height, bandPx, bandField } = params
  const size = { width, height, bandPx }

  if (!hasUsableSize(size)) {
    return null
  }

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

  const grid = solveSeamGrid({
    source,
    model,
    alpha,
    width,
    height,
    box,
    distances,
    bandPx,
    bandField,
  })

  if (isNil(grid)) {
    return null
  }

  const weights = seamWeights({ alpha, width, box, distances, grid, bandPx, bandField })

  return { box, weights }
}

function resolveSeamField(params: MixMaskBorderSeamParams): StructureSeamWeights | null {
  if (isUndefined(params.seam)) {
    return structureSeamWeights(params)
  }

  return params.seam
}

/**
 * Replaces the fixed smooth band mix with a feathered minimum-cost seam
 * between the source and the aligned model. Falls back to the smooth mix
 * when the band cannot host a seam graph.
 */
export function mixMaskBorderSeam(params: MixMaskBorderSeamParams): Buffer {
  const { source, base, alpha, width, height, bandPx, bandField } = params
  const out = Buffer.from(base)
  const buffers = { ...params, buffer: base }

  if (!hasUsableSize({ width, height, bandPx }) || !hasUsableBuffers(buffers)) {
    return out
  }

  const field = resolveSeamField(params)

  if (isNil(field)) {
    return mixMaskBorder({
      source,
      base,
      alpha,
      width,
      height,
      bandPx,
      bandField,
      box: params.box,
      distances: params.distances,
    })
  }

  applyWeights({
    source,
    base,
    out,
    alpha,
    weights: field.weights,
    width,
    box: field.box,
  })

  return out
}
