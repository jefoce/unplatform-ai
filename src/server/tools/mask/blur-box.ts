import 'server-only'

import type { SupportBox } from './border-distance'
import type { RgbaPixels } from './pixels'
import { byteAt, floatAt, intAt } from './read-at'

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

function blurRow(params: HorizontalParams): void {
  const { data, width, box, radius, columns, out } = params
  const window = radius * 2 + 1
  const span = box.width

  for (let y = 0; y < box.height; y += 1) {
    const row = (box.top + y) * width
    let sumR = 0
    let sumG = 0
    let sumB = 0

    for (let index = 0; index < window; index += 1) {
      const x = intAt(columns.start, index)
      const offset = (row + x) * 4

      sumR += byteAt(data, offset)
      sumG += byteAt(data, offset + 1)
      sumB += byteAt(data, offset + 2)
    }

    let target = y * span * 3

    for (let x = 0; x < span; x += 1) {
      out[target] = sumR / window
      out[target + 1] = sumG / window
      out[target + 2] = sumB / window
      const outgoing = intAt(columns.outgoing, x)
      const incoming = intAt(columns.incoming, x)
      const outOffset = (row + outgoing) * 4
      const inOffset = (row + incoming) * 4

      sumR += byteAt(data, inOffset) - byteAt(data, outOffset)
      sumG += byteAt(data, inOffset + 1) - byteAt(data, outOffset + 1)
      sumB += byteAt(data, inOffset + 2) - byteAt(data, outOffset + 2)
      target += 3
    }
  }
}

function blurColumn(params: VerticalParams): void {
  const { horizontal, box, radius, rows, out } = params
  const window = radius * 2 + 1
  const span = box.width

  for (let x = 0; x < span; x += 1) {
    let sumR = 0
    let sumG = 0
    let sumB = 0

    for (let index = 0; index < window; index += 1) {
      const row = intAt(rows.start, index)
      const source = (row * span + x) * 3

      sumR += floatAt(horizontal, source)
      sumG += floatAt(horizontal, source + 1)
      sumB += floatAt(horizontal, source + 2)
    }

    let target = x * 3

    for (let y = 0; y < box.height; y += 1) {
      out[target] = Math.min(255, Math.max(0, Math.round(sumR / window)))
      out[target + 1] = Math.min(255, Math.max(0, Math.round(sumG / window)))
      out[target + 2] = Math.min(255, Math.max(0, Math.round(sumB / window)))
      const outgoing = intAt(rows.outgoing, y)
      const incoming = intAt(rows.incoming, y)
      const outSource = (outgoing * span + x) * 3
      const inSource = (incoming * span + x) * 3

      sumR += floatAt(horizontal, inSource) - floatAt(horizontal, outSource)
      sumG += floatAt(horizontal, inSource + 1) - floatAt(horizontal, outSource + 1)
      sumB += floatAt(horizontal, inSource + 2) - floatAt(horizontal, outSource + 2)
      target += span * 3
    }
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
