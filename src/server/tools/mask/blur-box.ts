import 'server-only'

import type { SupportBox } from './border-distance'
import type { RgbaPixels } from './pixels'

interface BoxBlurParams {
  model: RgbaPixels
  box: SupportBox
  radius: number
}

interface AxisMap {
  start: Int32Array
  outgoing: Int32Array
  incoming: Int32Array
}

interface AxisMapParams {
  origin: number
  span: number
  limit: number
  radius: number
}

interface HorizontalParams {
  data: Buffer
  width: number
  box: SupportBox
  radius: number
  columns: AxisMap
  out: Float32Array
}

interface VerticalParams {
  horizontal: Float32Array
  box: SupportBox
  radius: number
  rows: AxisMap
  out: Uint8Array
}

function axisMap(params: AxisMapParams): AxisMap {
  const { origin, span, limit, radius } = params
  const window = radius * 2 + 1
  const start = new Int32Array(window)
  const outgoing = new Int32Array(span)
  const incoming = new Int32Array(span)

  for (let index = 0; index < window; index += 1) {
    start[index] = Math.min(limit - 1, Math.max(0, origin + index - radius))
  }

  for (let index = 0; index < span; index += 1) {
    outgoing[index] = Math.min(limit - 1, Math.max(0, origin + index - radius))
    incoming[index] = Math.min(limit - 1, Math.max(0, origin + index + radius + 1))
  }

  return { start, outgoing, incoming }
}

interface RowSums {
  red: number
  green: number
  blue: number
}

interface RowStartParams {
  data: Buffer
  columns: AxisMap
  row: number
  window: number
}

interface RowWriteParams {
  data: Buffer
  columns: AxisMap
  out: Float32Array
  row: number
  target: number
  span: number
  window: number
  sums: RowSums
}

interface ColumnSeedParams {
  horizontal: Float32Array
  rows: AxisMap
  window: number
  stride: number
  sums: Float64Array
}

interface ColumnRowParams {
  horizontal: Float32Array
  rows: AxisMap
  out: Uint8Array
  window: number
  stride: number
  sums: Float64Array
  y: number
}

function sumRowStart(params: RowStartParams): RowSums {
  const { data, columns, row, window } = params
  let red = 0
  let green = 0
  let blue = 0

  for (let index = 0; index < window; index += 1) {
    const x = columns.start[index] ?? 0
    const offset = (row + x) * 4

    red += data[offset] ?? 0
    green += data[offset + 1] ?? 0
    blue += data[offset + 2] ?? 0
  }

  return { red, green, blue }
}

function writeRowBlur(params: RowWriteParams): void {
  const { data, columns, out, row, target, span, window, sums } = params
  let write = target

  for (let x = 0; x < span; x += 1) {
    out[write] = sums.red / window
    out[write + 1] = sums.green / window
    out[write + 2] = sums.blue / window

    const outOffset = (row + (columns.outgoing[x] ?? 0)) * 4
    const inOffset = (row + (columns.incoming[x] ?? 0)) * 4

    sums.red += (data[inOffset] ?? 0) - (data[outOffset] ?? 0)
    sums.green += (data[inOffset + 1] ?? 0) - (data[outOffset + 1] ?? 0)
    sums.blue += (data[inOffset + 2] ?? 0) - (data[outOffset + 2] ?? 0)
    write += 3
  }
}

function blurRow(params: HorizontalParams): void {
  const { data, width, box, radius, columns, out } = params
  const window = radius * 2 + 1
  const span = box.width

  for (let y = 0; y < box.height; y += 1) {
    const row = (box.top + y) * width
    const sums = sumRowStart({ data, columns, row, window })

    writeRowBlur({ data, columns, out, row, target: y * span * 3, span, window, sums })
  }
}

function seedColumnSums(params: ColumnSeedParams): void {
  const { horizontal, rows, window, stride, sums } = params

  for (let index = 0; index < window; index += 1) {
    const row = rows.start[index] ?? 0
    const sourceOffset = row * stride

    for (let column = 0; column < stride; column += 1) {
      sums[column] = (sums[column] ?? 0) + (horizontal[sourceOffset + column] ?? 0)
    }
  }
}

function writeColumnRow(params: ColumnRowParams): void {
  const { horizontal, rows, out, window, stride, sums, y } = params
  const targetOffset = y * stride

  for (let column = 0; column < stride; column += 1) {
    const value = (sums[column] ?? 0) / window

    out[targetOffset + column] = Math.min(255, Math.max(0, Math.round(value)))
  }

  const outOffset = (rows.outgoing[y] ?? 0) * stride
  const inOffset = (rows.incoming[y] ?? 0) * stride

  for (let column = 0; column < stride; column += 1) {
    const delta = (horizontal[inOffset + column] ?? 0) - (horizontal[outOffset + column] ?? 0)

    sums[column] = (sums[column] ?? 0) + delta
  }
}

function blurColumn(params: VerticalParams): void {
  const { horizontal, box, radius, rows, out } = params
  const window = radius * 2 + 1
  const stride = box.width * 3
  const sums = new Float64Array(stride)

  seedColumnSums({ horizontal, rows, window, stride, sums })

  for (let y = 0; y < box.height; y += 1) {
    writeColumnRow({ horizontal, rows, out, window, stride, sums, y })
  }
}

/**
 * Separable box blur of the model RGB over its support box.
 */
export function boxBlurRgb(params: BoxBlurParams): Uint8Array {
  const { model, box, radius } = params
  const horizontal = new Float32Array(box.width * box.height * 3)
  const blurred = new Uint8Array(box.width * box.height * 3)
  const columns = axisMap({ origin: box.left, span: box.width, limit: model.width, radius })
  const rows = axisMap({ origin: 0, span: box.height, limit: box.height, radius })

  blurRow({ data: model.data, width: model.width, box, radius, columns, out: horizontal })
  blurColumn({ horizontal, box, radius, rows, out: blurred })

  return blurred
}
