import 'server-only'

import { clamp } from 'lodash-es'

import { MASK_DOF } from '@/core/constants'

import type { SupportBox } from './border-distance'
import type { RgbaPixels } from './pixels'
import { byteAt, intAt } from './read-at'

const SHARPNESS_FLOOR = 16
const SOURCE_SHARPNESS_MIN = 1
const SOFTNESS_MIN = 0.05

export interface SharpnessField {
  box: SupportBox
  tilePx: number
  columns: number
  rows: number
  source: Float32Array
  model: Float32Array
}

export interface MeasureSharpnessParams {
  source: RgbaPixels
  model: RgbaPixels
  box: SupportBox
  tilePx?: number
}

export interface SoftnessIndexParams {
  field: SharpnessField
  index: number
}

export interface SoftnessPointParams {
  field: SharpnessField
  x: number
  y: number
}

interface PaddedLumaPairParams {
  source: RgbaPixels
  model: RgbaPixels
  box: SupportBox
}

interface PaddedLumaPair {
  source: Float32Array
  model: Float32Array
}

interface TileEnergyParams {
  luma: Float32Array
  box: SupportBox
  columns: number
  rows: number
  tilePx: number
}

interface LaplacianParams {
  luma: Float32Array
  stride: number
  row: number
  x: number
}

interface AddEnergyParams {
  sums: Float64Array
  counts: Uint16Array
  tile: number
  energy: number
}

function paddedLumas(params: PaddedLumaPairParams): PaddedLumaPair {
  const { source, model, box } = params
  const stride = box.width + 2
  const size = stride * (box.height + 2)
  const sourceLuma = new Float32Array(size)
  const modelLuma = new Float32Array(size)
  const columns = new Int32Array(stride)

  for (let index = 0; index < stride; index += 1) {
    columns[index] = clamp(box.left + index - 1, 0, source.width - 1) * 4
  }

  for (let y = 0; y < box.height + 2; y += 1) {
    const sourceY = clamp(box.top + y - 1, 0, source.height - 1)
    const sourceRow = sourceY * source.width * 4
    const modelRow = sourceY * model.width * 4
    const targetRow = y * stride

    for (let index = 0; index < stride; index += 1) {
      const column = intAt(columns, index)
      const srcOffset = sourceRow + column
      const modOffset = modelRow + column
      const target = targetRow + index

      sourceLuma[target] =
        byteAt(source.data, srcOffset) * 0.2126 +
        byteAt(source.data, srcOffset + 1) * 0.7152 +
        byteAt(source.data, srcOffset + 2) * 0.0722

      modelLuma[target] =
        byteAt(model.data, modOffset) * 0.2126 +
        byteAt(model.data, modOffset + 1) * 0.7152 +
        byteAt(model.data, modOffset + 2) * 0.0722
    }
  }

  return { source: sourceLuma, model: modelLuma }
}

function laplacianAt(params: LaplacianParams): number {
  const { luma, stride, row, x } = params
  const center = luma[row + x] ?? 0

  return (
    4 * center -
    (luma[row + x - 1] ?? 0) -
    (luma[row + x + 1] ?? 0) -
    (luma[row - stride + x] ?? 0) -
    (luma[row + stride + x] ?? 0)
  )
}

function addTileEnergy(params: AddEnergyParams): void {
  const { sums, counts, tile, energy } = params

  sums[tile] = (sums[tile] ?? 0) + energy
  counts[tile] = (counts[tile] ?? 0) + 1
}

function tileEnergies(params: TileEnergyParams): Float32Array {
  const { luma, box, columns, rows, tilePx } = params
  const stride = box.width + 2
  const sums = new Float64Array(columns * rows)
  const counts = new Uint16Array(columns * rows)

  for (let y = 0; y < box.height; y += 1) {
    const row = (y + 1) * stride + 1
    const tileRow = Math.floor(y / tilePx) * columns

    for (let x = 0; x < box.width; x += 1) {
      const lap = laplacianAt({ luma, stride, row, x })
      const tile = tileRow + Math.floor(x / tilePx)

      addTileEnergy({ sums, counts, tile, energy: lap * lap })
    }
  }

  const out = new Float32Array(columns * rows)

  for (let index = 0; index < out.length; index += 1) {
    out[index] = (sums[index] ?? 0) / Math.max(1, counts[index] ?? 0)
  }

  return out
}

/**
 * Local high-frequency energy of the source and the model on the same small
 * tiles over the support box. Soft or out-of-focus source tiles score lower.
 */
export function measureSharpness(params: MeasureSharpnessParams): SharpnessField {
  const { source, model, box } = params
  const tilePx = params.tilePx ?? MASK_DOF.tilePx
  const columns = Math.ceil(box.width / tilePx)
  const rows = Math.ceil(box.height / tilePx)
  const luma = paddedLumas({ source, model, box })

  return {
    box,
    tilePx,
    columns,
    rows,
    source: tileEnergies({ luma: luma.source, box, columns, rows, tilePx }),
    model: tileEnergies({ luma: luma.model, box, columns, rows, tilePx }),
  }
}

export function sharpnessTileIndex(params: SoftnessPointParams): number {
  const { field, x, y } = params
  const { box, columns, rows, tilePx } = field

  if (columns <= 0 || rows <= 0) {
    return 0
  }

  const column = clamp(Math.floor((x - box.left) / tilePx), 0, columns - 1)
  const row = clamp(Math.floor((y - box.top) / tilePx), 0, rows - 1)

  return row * columns + column
}

/**
 * How much softer the source tile is than the model tile, from 0 to 1.
 */
export function softnessAtIndex(params: SoftnessIndexParams): number {
  const { field, index } = params
  const source = Math.max(0, field.source[index] ?? 0)
  const model = Math.max(0, field.model[index] ?? 0)

  if (source < SOURCE_SHARPNESS_MIN || model <= source) {
    return 0
  }

  const softness = (model - source) / (model + SHARPNESS_FLOOR)

  if (softness < SOFTNESS_MIN) {
    return 0
  }

  return clamp(softness, 0, 1)
}

export function softnessAtPoint(params: SoftnessPointParams): number {
  const index = sharpnessTileIndex(params)

  return softnessAtIndex({ field: params.field, index })
}
