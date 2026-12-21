import 'server-only'

import { clamp } from 'lodash-es'

import { isNearIdentityAlignment, type ModelAlignment } from './align-config'
import type { RgbaPixels } from './pixels'

export interface WarpModelAlignmentParams {
  model: RgbaPixels
  alignment: ModelAlignment
}

interface WarpRowParams {
  data: Buffer
  out: Buffer
  width: number
  y: number
  row0: number
  row1: number
  fy: number
  xAxis: WarpAxis
}

interface WarpAxis {
  index0: Int32Array
  index1: Int32Array
  fraction: Float64Array
}

interface WarpAxisParams {
  length: number
  scale: number
  shift: number
}

function warpAxis(params: WarpAxisParams): WarpAxis {
  const { length, scale, shift } = params
  const index0 = new Int32Array(length)
  const index1 = new Int32Array(length)
  const fraction = new Float64Array(length)
  const center = (length - 1) / 2

  for (let index = 0; index < length; index += 1) {
    const mapped = clamp(center + scale * (index - center) + shift, 0, length - 1)
    const low = Math.floor(mapped)
    const high = Math.min(low + 1, length - 1)

    index0[index] = low
    index1[index] = high
    fraction[index] = mapped - low
  }

  return { index0, index1, fraction }
}

function warpRow(params: WarpRowParams): void {
  const { data, out, width, y, row0, row1, fy, xAxis } = params
  const inverseY = 1 - fy

  for (let x = 0; x < width; x += 1) {
    const x0 = xAxis.index0[x] ?? 0
    const x1 = xAxis.index1[x] ?? 0
    const fx = xAxis.fraction[x] ?? 0
    const inverseX = 1 - fx
    const aOffset = (row0 + x0) * 4
    const bOffset = (row0 + x1) * 4
    const cOffset = (row1 + x0) * 4
    const dOffset = (row1 + x1) * 4
    const offset = (y * width + x) * 4

    for (let channel = 0; channel < 4; channel += 1) {
      const a = data[aOffset + channel] ?? 0
      const b = data[bOffset + channel] ?? 0
      const c = data[cOffset + channel] ?? 0
      const d = data[dOffset + channel] ?? 0
      const top = a * inverseX + b * fx
      const bottom = c * inverseX + d * fx

      out[offset + channel] = Math.round(top * inverseY + bottom * fy)
    }
  }
}

export function warpModelAlignment(params: WarpModelAlignmentParams): RgbaPixels {
  const { model, alignment } = params

  if (isNearIdentityAlignment(alignment)) {
    return model
  }

  const { data, width, height } = model
  const out = Buffer.alloc(width * height * 4)
  const xAxis = warpAxis({ length: width, scale: alignment.scale, shift: alignment.shiftX })
  const yAxis = warpAxis({ length: height, scale: alignment.scale, shift: alignment.shiftY })

  for (let y = 0; y < height; y += 1) {
    const y0 = yAxis.index0[y] ?? 0
    const y1 = yAxis.index1[y] ?? 0
    const fy = yAxis.fraction[y] ?? 0

    warpRow({ data, out, width, y, row0: y0 * width, row1: y1 * width, fy, xAxis })
  }

  return { data: out, width, height }
}
