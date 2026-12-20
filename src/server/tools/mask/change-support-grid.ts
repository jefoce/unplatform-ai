import 'server-only'

import { isEmpty } from 'lodash-es'

import { MASK_CHANGE } from '@/core/constants'

import type { RgbaPixels } from './pixels'

export interface SearchBox {
  left: number
  top: number
  right: number
  bottom: number
}

export interface GridParams {
  source: RgbaPixels
  model: RgbaPixels
  box: SearchBox
  factor: number
}

export interface SampleGrid {
  width: number
  height: number
  values: Float32Array
}

interface BlurLineParams {
  input: Float32Array
  output: Float32Array
  start: number
  step: number
  length: number
  radius: number
}

interface BlurAxisParams {
  grid: SampleGrid
  input: Float32Array
  output: Float32Array
  radius: number
}

interface BlurParams {
  grid: SampleGrid
  radius: number
}

export interface ThresholdParams {
  grid: SampleGrid
  area: Uint8Array
  sourceWidth: number
  box: SearchBox
  factor: number
}

interface DiffPointParams extends GridParams {
  x: number
  y: number
}

function diffAt(params: DiffPointParams): number {
  const { source, model, x, y } = params
  const offset = (y * source.width + x) * 4
  const dr = (model.data[offset] ?? 0) - (source.data[offset] ?? 0)
  const dg = (model.data[offset + 1] ?? 0) - (source.data[offset + 1] ?? 0)
  const db = (model.data[offset + 2] ?? 0) - (source.data[offset + 2] ?? 0)

  return Math.sqrt(dr * dr + dg * dg + db * db)
}

export function sampleGrid(params: GridParams): SampleGrid {
  const { box, factor } = params
  const width = Math.max(1, Math.floor((box.right - box.left) / factor) + 1)
  const height = Math.max(1, Math.floor((box.bottom - box.top) / factor) + 1)
  const values = new Float32Array(width * height)
  const offset = Math.floor(factor / 2)

  for (let gy = 0; gy < height; gy += 1) {
    const y = Math.min(box.bottom, box.top + gy * factor + offset)

    for (let gx = 0; gx < width; gx += 1) {
      const x = Math.min(box.right, box.left + gx * factor + offset)

      values[gy * width + gx] = diffAt({ ...params, x, y })
    }
  }

  return { width, height, values }
}

function blurLine(params: BlurLineParams): void {
  const { input, output, start, step, length, radius } = params
  const prefix = new Float64Array(length + 1)

  for (let index = 0; index < length; index += 1) {
    prefix[index + 1] = (prefix[index] ?? 0) + (input[start + index * step] ?? 0)
  }

  for (let index = 0; index < length; index += 1) {
    const from = Math.max(0, index - radius)
    const to = Math.min(length, index + radius + 1)
    const total = (prefix[to] ?? 0) - (prefix[from] ?? 0)

    output[start + index * step] = total / (to - from)
  }
}

function blurRows(params: BlurAxisParams): void {
  const { grid, input, output, radius } = params

  for (let y = 0; y < grid.height; y += 1) {
    blurLine({ input, output, start: y * grid.width, step: 1, length: grid.width, radius })
  }
}

function blurColumns(params: BlurAxisParams): void {
  const { grid, input, output, radius } = params

  for (let x = 0; x < grid.width; x += 1) {
    blurLine({ input, output, start: x, step: grid.width, length: grid.height, radius })
  }
}

export function boxBlur(params: BlurParams): SampleGrid {
  const { grid, radius } = params

  if (radius <= 0) {
    return grid
  }

  const horizontal = new Float32Array(grid.values.length)
  const values = new Float32Array(grid.values.length)

  blurRows({ grid, input: grid.values, output: horizontal, radius })
  blurColumns({ grid, input: horizontal, output: values, radius })

  return { width: grid.width, height: grid.height, values }
}

function medianOf(values: number[]): number {
  if (isEmpty(values)) {
    return 0
  }

  const sorted = [...values].sort((first, second) => {
    return first - second
  })

  const middle = Math.floor(sorted.length / 2)

  if (sorted.length % 2 === 1) {
    return sorted[middle] ?? 0
  }

  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

export function thresholdOf(params: ThresholdParams): number {
  const { grid, area, sourceWidth, box, factor } = params
  const total = grid.width * grid.height
  const stride = Math.max(1, Math.floor(total / 4096))
  const samples: number[] = []

  for (let cell = 0; cell < total; cell += stride) {
    const gx = cell % grid.width
    const gy = Math.floor(cell / grid.width)
    const x = Math.min(box.right, box.left + gx * factor)
    const y = Math.min(box.bottom, box.top + gy * factor)

    if ((area[y * sourceWidth + x] ?? 0) > 0) {
      continue
    }

    samples.push(grid.values[cell] ?? 0)
  }

  const median = medianOf(samples)

  const deviations = samples.map((value) => {
    return Math.abs(value - median)
  })

  const mad = medianOf(deviations)

  return Math.max(MASK_CHANGE.minDiff, median + MASK_CHANGE.madFactor * mad)
}

export function blurRadius(factor: number): number {
  return Math.max(1, Math.round(MASK_CHANGE.blurPx / factor))
}
