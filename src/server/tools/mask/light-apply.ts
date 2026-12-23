import 'server-only'

import { MASK_LIGHT } from '@/core/constants'

import type { LightGrid } from './light-grid'
import type { RgbaPixels } from './pixels'
import { byteAt, floatAt } from './read-at'

export interface ApplyFieldParams {
  out: Buffer
  source: RgbaPixels
  model: RgbaPixels
  field: Float32Array
  grid: LightGrid
  imageWidth: number
  imageHeight: number
}

interface RowParams {
  field: Float32Array
  row: Float32Array
  grid: LightGrid
  y: number
}

interface PixelParams {
  out: Buffer
  source: RgbaPixels
  model: RgbaPixels
  row: Float32Array
  grid: LightGrid
  imageWidth: number
  x: number
  y: number
}

interface PixelWeightParams {
  row: Float32Array
  grid: LightGrid
  x: number
}

interface WeightValues {
  tx: number
  p0: number
  p1: number
  modelWeight: number
  lightWeight: number
}

interface CorrectionParams {
  row: Float32Array
  p0: number
  p1: number
  tx: number
  offset: number
  s0: number
  s1: number
  s2: number
}

interface WriteChannelParams {
  out: Buffer
  source: RgbaPixels
  model: RgbaPixels
  q: number
  channel: number
  modelWeight: number
  lightWeight: number
  correction: number
}

interface ApplyColorParams {
  out: Buffer
  source: RgbaPixels
  model: RgbaPixels
  row: Float32Array
  q: number
  weights: WeightValues
  s0: number
  s1: number
  s2: number
}

function fillRow(params: RowParams): void {
  const { field, row, grid, y } = params
  const { top, width, height, cell } = grid
  const fy = Math.min(height - 1, Math.max(0, (y + 0.5) / cell - 0.5 - top))
  const y0 = Math.floor(fy)
  const y1 = Math.min(height - 1, y0 + 1)
  const ty = fy - y0
  const o0 = y0 * width * 14
  const o1 = y1 * width * 14

  for (let j = 0; j < width * 14; j += 1) {
    row[j] = floatAt(field, o0 + j) * (1 - ty) + floatAt(field, o1 + j) * ty
  }
}

function pixelWeights(params: PixelWeightParams): WeightValues {
  const { row, grid, x } = params
  const { left, width, cell } = grid
  const fx = Math.min(width - 1, Math.max(0, (x + 0.5) / cell - 0.5 - left))
  const x0 = Math.floor(fx)
  const x1 = Math.min(width - 1, x0 + 1)
  const tx = fx - x0
  const p0 = x0 * 14
  const p1 = x1 * 14

  return {
    tx,
    p0,
    p1,
    modelWeight: floatAt(row, p0 + 12) * (1 - tx) + floatAt(row, p1 + 12) * tx,
    lightWeight: floatAt(row, p0 + 13) * (1 - tx) + floatAt(row, p1 + 13) * tx,
  }
}

function channelCorrection(params: CorrectionParams): number {
  const { row, p0, p1, tx, offset, s0, s1, s2 } = params
  const v0 = floatAt(row, p0 + offset) * (1 - tx) + floatAt(row, p1 + offset) * tx
  const v1 = floatAt(row, p0 + offset + 1) * (1 - tx) + floatAt(row, p1 + offset + 1) * tx
  const v2 = floatAt(row, p0 + offset + 2) * (1 - tx) + floatAt(row, p1 + offset + 2) * tx
  const v3 = floatAt(row, p0 + offset + 3) * (1 - tx) + floatAt(row, p1 + offset + 3) * tx
  let correction = v0 * s0 + v1 * s1 + v2 * s2 + v3

  if (correction > MASK_LIGHT.dead) {
    correction -= MASK_LIGHT.dead
  } else if (correction < -MASK_LIGHT.dead) {
    correction += MASK_LIGHT.dead
  } else {
    correction = 0
  }

  return correction
}

function writeChannel(params: WriteChannelParams): void {
  const { out, source, model, q, channel, modelWeight, lightWeight, correction } = params
  const sourceValue = byteAt(source.data, q + channel)
  const modelValue = byteAt(model.data, q + channel)

  const value =
    sourceValue + modelWeight * (modelValue - sourceValue - correction) + lightWeight * correction

  if (value < 0) {
    out[q + channel] = 0
  } else if (value > 255) {
    out[q + channel] = 255
  } else {
    out[q + channel] = Math.round(value)
  }
}

function applyColor(params: ApplyColorParams): void {
  const { out, source, model, row, q, weights, s0, s1, s2 } = params

  for (let channel = 0; channel < 3; channel += 1) {
    const correction = channelCorrection({
      row,
      p0: weights.p0,
      p1: weights.p1,
      tx: weights.tx,
      offset: channel * 4,
      s0,
      s1,
      s2,
    })

    writeChannel({
      out,
      source,
      model,
      q,
      channel,
      modelWeight: weights.modelWeight,
      lightWeight: weights.lightWeight,
      correction,
    })
  }
}

function applyPixel(params: PixelParams): void {
  const { out, source, model, row, grid, imageWidth, x, y } = params
  const weights = pixelWeights({ row, grid, x })
  const q = (y * imageWidth + x) * 4

  // The old composite can leave a faint fringe here, so restore the photo.
  if (weights.modelWeight <= 0 && weights.lightWeight <= 0) {
    out[q] = byteAt(source.data, q)
    out[q + 1] = byteAt(source.data, q + 1)
    out[q + 2] = byteAt(source.data, q + 2)

    return
  }

  const s0 = byteAt(source.data, q)
  const s1 = byteAt(source.data, q + 1)
  const s2 = byteAt(source.data, q + 2)

  if (weights.modelWeight >= 1 && weights.lightWeight >= 1) {
    out[q] = byteAt(model.data, q)
    out[q + 1] = byteAt(model.data, q + 1)
    out[q + 2] = byteAt(model.data, q + 2)

    return
  }

  applyColor({ out, source, model, row, q, weights, s0, s1, s2 })
}

export function applyField(params: ApplyFieldParams): void {
  const { out, source, model, field, grid, imageWidth, imageHeight } = params
  const { left, top, width, height, cell } = grid
  const row = new Float32Array(width * 14)
  const yEnd = Math.min(imageHeight, (top + height) * cell)
  const xEnd = Math.min(imageWidth, (left + width) * cell)

  for (let y = top * cell; y < yEnd; y += 1) {
    fillRow({ field, row, grid, y })

    for (let x = left * cell; x < xEnd; x += 1) {
      applyPixel({ out, source, model, row, grid, imageWidth, x, y })
    }
  }
}
