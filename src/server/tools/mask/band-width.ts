import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { MASK_DOF } from '@/core/constants'

import type { SupportBox } from './border-distance'
import type { DepthGuardField } from './depth-guard'
import { type SharpnessField, softnessAtIndex } from './sharpness'

export interface BandWidthField {
  box: SupportBox
  basePx: number
  maxPx: number
  values: Uint16Array
}

export interface BuildBandWidthParams {
  sharpness: SharpnessField
  basePx: number
  marginPx: number
  distances?: Float64Array | null
  depthGuard?: DepthGuardField | null
}

export interface BandWidthPointParams {
  field?: BandWidthField | null
  x: number
  y: number
  fallbackPx: number
}

export interface BandValuesForBoxParams {
  field?: BandWidthField | null
  box: SupportBox
}

export interface BandRowParams {
  values: Uint16Array | null
  field?: BandWidthField | null
  box: SupportBox
  bandPx: number
  y: number
}

interface TileBandsParams {
  sharpness: SharpnessField
  basePx: number
  capPx: number
}

interface FillBandParams {
  sharpness: SharpnessField
  tileBands: Uint16Array
  basePx: number
  layerDistances: Uint16Array | null
  values: Uint16Array
}

interface MaxBandParams {
  values: Uint16Array
  distances: Float64Array | null
  basePx: number
}

export function bandValuesForBox(params: BandValuesForBoxParams): Uint16Array | null {
  const { field, box } = params

  if (isNil(field)) {
    return null
  }

  if (field.box.left !== box.left) {
    return null
  }

  if (field.box.top !== box.top) {
    return null
  }

  if (field.box.width !== box.width) {
    return null
  }

  if (field.box.height !== box.height) {
    return null
  }

  return field.values
}

export function bandRowValues(params: BandRowParams): Uint16Array {
  const { values, field, box, bandPx, y } = params

  if (!isNil(values)) {
    const row = y * box.width

    return values.subarray(row, row + box.width)
  }

  const row = new Uint16Array(box.width)

  for (let x = 0; x < box.width; x += 1) {
    row[x] = bandWidthAt({
      field,
      x: box.left + x,
      y: box.top + y,
      fallbackPx: bandPx,
    })
  }

  return row
}

function buildTileBands(params: TileBandsParams): Uint16Array {
  const { sharpness, basePx, capPx } = params
  const tileBands = new Uint16Array(sharpness.columns * sharpness.rows)

  for (let index = 0; index < tileBands.length; index += 1) {
    const softness = softnessAtIndex({ field: sharpness, index })
    const scaled = Math.round(basePx * (1 + (MASK_DOF.bandScale - 1) * softness))

    tileBands[index] = clamp(scaled, basePx, capPx)
  }

  return tileBands
}

function tileColumnsOf(sharpness: SharpnessField): Int32Array {
  const columns = new Int32Array(sharpness.box.width)

  for (let x = 0; x < columns.length; x += 1) {
    columns[x] = Math.floor(x / sharpness.tilePx)
  }

  return columns
}

function fillPlainBands(params: FillBandParams): void {
  const { sharpness, tileBands, basePx, values } = params
  const { columns, box } = sharpness
  const tileColumns = tileColumnsOf(sharpness)

  for (let y = 0; y < box.height; y += 1) {
    const tileRow = Math.floor(y / sharpness.tilePx) * columns
    const row = y * box.width

    for (let x = 0; x < box.width; x += 1) {
      values[row + x] = tileBands[tileRow + (tileColumns[x] ?? 0)] ?? basePx
    }
  }
}

function fillGatedBands(params: FillBandParams): void {
  const { sharpness, tileBands, basePx, layerDistances, values } = params
  const depthLayer = layerDistances ?? new Uint16Array(0)
  const { columns, box } = sharpness
  const tileColumns = tileColumnsOf(sharpness)

  for (let y = 0; y < box.height; y += 1) {
    const tileRow = Math.floor(y / sharpness.tilePx) * columns
    const row = y * box.width

    for (let x = 0; x < box.width; x += 1) {
      const index = row + x
      const adaptive = tileBands[tileRow + (tileColumns[x] ?? 0)] ?? basePx
      const layerDistance = depthLayer[index] ?? 65535
      let value = adaptive

      if (layerDistance >= adaptive) {
        value = 0
      }

      values[index] = value
    }
  }
}

function fillBandValues(params: FillBandParams): void {
  if (isNil(params.layerDistances)) {
    fillPlainBands(params)

    return
  }

  fillGatedBands(params)
}

function maxAppliedBand(params: MaxBandParams): number {
  const { values, distances, basePx } = params
  let maxPx = basePx

  if (isNil(distances)) {
    for (const value of values) {
      if (value > maxPx) {
        maxPx = value
      }
    }

    return maxPx
  }

  for (const [index, value_] of values.entries()) {
    const value = value_ ?? 0

    if (value <= maxPx) {
      continue
    }

    const distance = distances[index] ?? Number.POSITIVE_INFINITY

    if (distance < value) {
      maxPx = value
    }
  }

  return maxPx
}

/**
 * Per-pixel border band width. Soft source tiles widen the base band up to the
 * configured scale and the safe margin. Depth guard tiles that lie past a
 * depth boundary receive zero, so no blend reaches another depth layer.
 */
export function buildBandWidthField(params: BuildBandWidthParams): BandWidthField {
  const { sharpness, basePx, marginPx } = params
  const depthGuard = params.depthGuard ?? null
  const distances = params.distances ?? null
  const { box } = sharpness
  const capPx = Math.max(basePx, Math.min(marginPx, Math.round(basePx * MASK_DOF.bandScale)))
  const tileBands = buildTileBands({ sharpness, basePx, capPx })
  const values = new Uint16Array(box.width * box.height)
  const layerDistances = depthGuard?.layerDistance ?? null

  fillBandValues({ sharpness, tileBands, basePx, layerDistances, values })
  const maxPx = maxAppliedBand({ values, distances, basePx })

  return { box, basePx, maxPx, values }
}

export function bandWidthAt(params: BandWidthPointParams): number {
  const { field, x, y, fallbackPx } = params

  if (isNil(field)) {
    return fallbackPx
  }

  const { box } = field

  if (x < box.left || y < box.top || x >= box.left + box.width || y >= box.top + box.height) {
    return fallbackPx
  }

  return field.values[(y - box.top) * box.width + (x - box.left)] ?? fallbackPx
}
