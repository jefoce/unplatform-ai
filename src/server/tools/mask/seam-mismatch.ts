import 'server-only'

import type { RgbaPixels } from './pixels'
import { MASK_SEAM } from './seam-config'

interface MismatchParams {
  source: RgbaPixels
  model: RgbaPixels
  width: number
  height: number
  x: number
  y: number
}

interface DilationParams {
  mismatch: Float32Array
  columns: number
  rows: number
  radius: number
}

interface StructureParams {
  raw: Uint8Array
  columns: number
  rows: number
  radius: number
}

interface MismatchCosts {
  total: number
  gradient: number
}

interface AxisParams {
  values: Float32Array
  columns: number
  rows: number
  radius: number
}

function byteAt(data: Buffer, offset: number): number {
  return data[offset] ?? 0
}

/**
 * Normalized per-pixel colour and gradient difference between source and
 * aligned model output.
 */
export function mismatchCosts(params: MismatchParams): MismatchCosts {
  const { source, model, width, height, x, y } = params
  const left = Math.max(0, x - 1)
  const right = Math.min(width - 1, x + 1)
  const up = Math.max(0, y - 1)
  const down = Math.min(height - 1, y + 1)
  const leftIndex = (y * width + left) * 4
  const rightIndex = (y * width + right) * 4
  const upIndex = (up * width + x) * 4
  const downIndex = (down * width + x) * 4
  const same = (y * width + x) * 4
  let colour = 0
  let gradientSquared = 0

  for (let channel = 0; channel < 3; channel += 1) {
    const sourceValue = byteAt(source.data, same + channel)
    const modelValue = byteAt(model.data, same + channel)
    const dr = sourceValue - modelValue

    colour += dr * dr

    const sourceX =
      (byteAt(source.data, rightIndex + channel) - byteAt(source.data, leftIndex + channel)) * 0.5

    const modelX =
      (byteAt(model.data, rightIndex + channel) - byteAt(model.data, leftIndex + channel)) * 0.5

    const sourceY =
      (byteAt(source.data, downIndex + channel) - byteAt(source.data, upIndex + channel)) * 0.5

    const modelY =
      (byteAt(model.data, downIndex + channel) - byteAt(model.data, upIndex + channel)) * 0.5

    const dx = sourceX - modelX
    const dy = sourceY - modelY

    gradientSquared += dx * dx + dy * dy
  }

  const gradient = Math.sqrt(gradientSquared)
  const gradientCost = (MASK_SEAM.gradientWeight * gradient) / MASK_SEAM.colorScale

  return {
    total: Math.sqrt(colour) / MASK_SEAM.colorScale + gradientCost,
    gradient: gradientCost,
  }
}

function dilateRows(params: AxisParams): Float32Array {
  const { values, columns, rows, radius } = params
  const out = new Float32Array(values.length)

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const start = Math.max(0, column - radius)
      const end = Math.min(columns - 1, column + radius)
      let value = 0

      for (let cursor = start; cursor <= end; cursor += 1) {
        value = Math.max(value, values[row * columns + cursor] ?? 0)
      }

      out[row * columns + column] = value
    }
  }

  return out
}

function dilateColumns(params: AxisParams): Float32Array {
  const { values, columns, rows, radius } = params
  const out = new Float32Array(values.length)

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const start = Math.max(0, row - radius)
      const end = Math.min(rows - 1, row + radius)
      let value = 0

      for (let cursor = start; cursor <= end; cursor += 1) {
        value = Math.max(value, values[cursor * columns + column] ?? 0)
      }

      out[row * columns + column] = value
    }
  }

  return out
}

/**
 * Maximum mismatch cost in a square window, keeping the seam a feather
 * width away from mismatched structure.
 */
export function dilateMismatch(params: DilationParams): Float32Array {
  const { mismatch, columns, rows, radius } = params
  const wide = dilateRows({ values: mismatch, columns, rows, radius })

  return dilateColumns({ values: wide, columns, rows, radius })
}

/**
 * Spreads marked structure cells by the feather radius so the blend uses the
 * narrow seam transition around mismatched edges.
 */
export function expandStructure(params: StructureParams): Uint8Array {
  const { raw, columns, rows, radius } = params
  const values = new Float32Array(raw.length)

  for (const [index, element] of raw.entries()) {
    if ((element ?? 0) !== 0) {
      values[index] = 1
    }
  }

  const spread = dilateMismatch({ mismatch: values, columns, rows, radius })
  const out = new Uint8Array(raw.length)

  for (const [index, element] of spread.entries()) {
    if ((element ?? 0) > 0) {
      out[index] = 1
    }
  }

  return out
}
