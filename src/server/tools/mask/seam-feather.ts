import 'server-only'

import { bandRowValues, bandValuesForBox, type BandWidthField } from './band-width'
import type { SupportBox } from './border-distance'
import { byteAt, floatAt } from './read-at'
import { MASK_SEAM } from './seam-config'
import type { SeamGrid } from './seam-grid'

const readByte = byteAt
const readFloat = floatAt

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
  const prefix = new Float64Array(columns + 1)

  for (let row = 0; row < rows; row += 1) {
    const offset = row * columns

    for (let column = 0; column < columns; column += 1) {
      prefix[column + 1] = (prefix[column] ?? 0) + (values[offset + column] ?? 0)
    }

    for (let column = 0; column < columns; column += 1) {
      const start = Math.max(0, column - radius)
      const end = Math.min(columns, column + radius + 1)
      const realWindow = end - start

      out[offset + column] = ((prefix[end] ?? 0) - (prefix[start] ?? 0)) / realWindow
    }
  }

  return out
}

function blurColumns(params: AxisBlurParams): Float32Array {
  const { values, columns, rows, radius } = params
  const out = new Float32Array(columns * rows)
  const prefix = new Float64Array(rows + 1)

  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      prefix[row + 1] = (prefix[row] ?? 0) + (values[row * columns + column] ?? 0)
    }

    for (let row = 0; row < rows; row += 1) {
      const start = Math.max(0, row - radius)
      const end = Math.min(rows, row + radius + 1)
      const realWindow = end - start

      out[row * columns + column] = ((prefix[end] ?? 0) - (prefix[start] ?? 0)) / realWindow
    }
  }

  return out
}

function blurredLabels(params: BlurParams): Float32Array {
  const { values, columns, rows, radius } = params
  const wide = blurRows({ values, columns, rows, radius })

  return blurColumns({ values: wide, columns, rows, radius })
}

interface WeightRowParams extends WeightsParams {
  bandValues: Uint16Array | null
  weights: Uint8Array
  y: number
}

function fillWeightRow(params: WeightRowParams): void {
  const {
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
    bandValues,
    weights,
    y,
  } = params

  const { columns: gridColumns, rows: gridRows, scale: gridScale } = grid
  const alphaRow = (box.top + y) * width + box.left
  const boxRow = y * box.width
  const gridY = y / gridScale
  const y0 = Math.floor(gridY)
  const y1 = Math.min(y0 + 1, gridRows - 1)
  const ty = gridY - y0
  const invTy = 1 - ty
  const rowBand = bandRowValues({ values: bandValues, field: bandField, box, bandPx, y })

  for (let x = 0; x < box.width; x += 1) {
    if (readByte(alpha, alphaRow + x) === 0) {
      continue
    }

    const boxIndex = boxRow + x
    const distance = distances[boxIndex] ?? 0

    if (distance <= MASK_SEAM.boundaryDistancePx) {
      continue
    }

    const localBandPx = rowBand[x] ?? bandPx

    if (distance >= localBandPx) {
      weights[boxIndex] = 255
      continue
    }

    const gridX = x / gridScale
    const x0 = Math.floor(gridX)
    const x1 = Math.min(x0 + 1, gridColumns - 1)
    const tx = gridX - x0
    const invTx = 1 - tx
    const row0 = y0 * gridColumns
    const row1 = y1 * gridColumns

    const structureValue =
      (readFloat(structure, row0 + x0) * invTx + readFloat(structure, row0 + x1) * tx) * invTy +
      (readFloat(structure, row1 + x0) * invTx + readFloat(structure, row1 + x1) * tx) * ty

    const amount = Math.min(1, Math.max(0, structureValue))

    const wideValue =
      (readFloat(wide, row0 + x0) * invTx + readFloat(wide, row0 + x1) * tx) * invTy +
      (readFloat(wide, row1 + x0) * invTx + readFloat(wide, row1 + x1) * tx) * ty

    const narrowValue =
      (readFloat(narrow, row0 + x0) * invTx + readFloat(narrow, row0 + x1) * tx) * invTy +
      (readFloat(narrow, row1 + x0) * invTx + readFloat(narrow, row1 + x1) * tx) * ty

    const blended = wideValue * (1 - amount) + narrowValue * amount
    const value = Math.min(1, Math.max(0, blended))
    const smooth = value * value * (3 - 2 * value)
    // Fade the blurred weight to one by the local band end so the inner edge cannot step.
    const t = Math.min(1, Math.max(0, (distance / localBandPx - 0.5) / 0.5))
    const fade = t * t * (3 - 2 * t)
    const weight = smooth + (1 - smooth) * fade

    weights[boxIndex] = Math.round(weight * 255)
  }
}

function fillWeights(params: WeightsParams): Uint8Array {
  const { alpha, width, box, distances, wide, narrow, structure, grid, bandPx, bandField } = params
  const weights = new Uint8Array(box.width * box.height)
  const bandValues = bandValuesForBox({ field: bandField, box })

  for (let y = 0; y < box.height; y += 1) {
    fillWeightRow({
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
      bandValues,
      weights,
      y,
    })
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
