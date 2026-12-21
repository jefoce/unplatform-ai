import 'server-only'

import { clamp } from 'lodash-es'

import { bandWidthAt, type BandWidthField } from './band-width'
import type { SupportBox } from './border-distance'
import { MASK_SEAM } from './seam-config'
import type { SeamGrid } from './seam-grid'

interface SeamWeightParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  grid: SeamGrid
  bandPx: number
  bandField?: BandWidthField | null
}

interface BlurParams {
  values: Uint8Array | Float32Array
  columns: number
  rows: number
  radius: number
}

interface AxisBlurParams {
  values: Float32Array
  columns: number
  rows: number
  radius: number
}

interface BandSampleParams {
  field: Float32Array
  grid: SeamGrid
  x: number
  y: number
}

interface WeightsParams {
  alpha: Uint8Array
  width: number
  box: SupportBox
  distances: Float64Array
  wide: Float32Array
  narrow: Float32Array
  structure: Float32Array
  grid: SeamGrid
  bandPx: number
  bandField?: BandWidthField | null
}

function blurRows(params: BlurParams): Float32Array {
  const { values, columns, rows, radius } = params
  const out = new Float32Array(columns * rows)
  const window = radius * 2 + 1
  const prefix = new Float64Array(columns + 1)

  for (let row = 0; row < rows; row += 1) {
    const offset = row * columns

    for (let column = 0; column < columns; column += 1) {
      prefix[column + 1] = (prefix[column] ?? 0) + (values[offset + column] ?? 0)
    }

    for (let column = 0; column < columns; column += 1) {
      const start = Math.max(0, column - radius)
      const end = Math.min(columns, column + radius + 1)

      out[offset + column] = ((prefix[end] ?? 0) - (prefix[start] ?? 0)) / window
    }
  }

  return out
}

function blurColumns(params: AxisBlurParams): Float32Array {
  const { values, columns, rows, radius } = params
  const out = new Float32Array(columns * rows)
  const window = radius * 2 + 1
  const prefix = new Float64Array(rows + 1)

  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      prefix[row + 1] = (prefix[row] ?? 0) + (values[row * columns + column] ?? 0)
    }

    for (let row = 0; row < rows; row += 1) {
      const start = Math.max(0, row - radius)
      const end = Math.min(rows, row + radius + 1)

      out[row * columns + column] = ((prefix[end] ?? 0) - (prefix[start] ?? 0)) / window
    }
  }

  return out
}

function blurredLabels(params: BlurParams): Float32Array {
  const { values, columns, rows, radius } = params
  const wide = blurRows({ values, columns, rows, radius })

  return blurColumns({ values: wide, columns, rows, radius })
}

function sampleBand(params: BandSampleParams): number {
  const { field, grid, x, y } = params
  const { columns, rows, scale } = grid
  const gridX = x / scale
  const gridY = y / scale
  const x0 = Math.floor(gridX)
  const y0 = Math.floor(gridY)
  const x1 = Math.min(x0 + 1, columns - 1)
  const y1 = Math.min(y0 + 1, rows - 1)
  const tx = gridX - x0
  const ty = gridY - y0
  const top = (field[y0 * columns + x0] ?? 0) * (1 - tx) + (field[y0 * columns + x1] ?? 0) * tx
  const bottom = (field[y1 * columns + x0] ?? 0) * (1 - tx) + (field[y1 * columns + x1] ?? 0) * tx

  return top * (1 - ty) + bottom * ty
}

function fillWeights(params: WeightsParams): Uint8Array {
  const { alpha, width, box, distances, wide, narrow, structure, grid, bandPx, bandField } = params
  const weights = new Uint8Array(box.width * box.height)

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const boxIndex = y * box.width + x
      const alphaIndex = (box.top + y) * width + box.left + x

      if ((alpha[alphaIndex] ?? 0) === 0) {
        continue
      }

      const distance = distances[boxIndex] ?? 0

      if (distance <= MASK_SEAM.boundaryDistancePx) {
        continue
      }

      const localBandPx = bandWidthAt({
        field: bandField,
        x: box.left + x,
        y: box.top + y,
        fallbackPx: bandPx,
      })

      if (distance >= localBandPx) {
        weights[boxIndex] = 255
        continue
      }

      const amount = clamp(sampleBand({ field: structure, grid, x, y }), 0, 1)
      const wideValue = sampleBand({ field: wide, grid, x, y })
      const narrowValue = sampleBand({ field: narrow, grid, x, y })
      const blended = wideValue * (1 - amount) + narrowValue * amount
      const value = clamp(blended, 0, 1)

      weights[boxIndex] = Math.round(value * value * (3 - 2 * value) * 255)
    }
  }

  return weights
}

/**
 * Feather weights across the solved seam on the band's sample grid.
 */
export function seamWeights(params: SeamWeightParams): Uint8Array {
  const { alpha, width, box, distances, grid, bandPx, bandField } = params
  const extraBandPx = bandField?.maxPx ?? 0
  const effectiveBandPx = Math.max(bandPx, extraBandPx)

  const wideRadius = Math.max(
    1,
    Math.round((effectiveBandPx * MASK_SEAM.featherShare) / grid.scale),
  )

  const narrowRadius = Math.max(
    1,
    Math.round((effectiveBandPx * MASK_SEAM.seamFeatherShare) / grid.scale),
  )

  const labels = {
    values: grid.labels,
    columns: grid.columns,
    rows: grid.rows,
  }

  const wide = blurredLabels({ ...labels, radius: wideRadius })
  const narrow = blurredLabels({ ...labels, radius: narrowRadius })

  const structure = blurredLabels({
    values: grid.structure,
    columns: grid.columns,
    rows: grid.rows,
    radius: 1,
  })

  return fillWeights({
    alpha,
    width,
    box,
    distances,
    wide,
    narrow,
    structure,
    grid,
    bandPx,
    bandField,
  })
}
