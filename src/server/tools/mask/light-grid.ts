import 'server-only'

import { isNil } from 'lodash-es'

import { maskBorderDistances } from './border-distance'
import type { RgbaPixels } from './pixels'
import { byteAt, floatAt } from './read-at'

export type ChannelTracks = [Float32Array, Float32Array, Float32Array]

export interface LightGrid {
  left: number
  top: number
  width: number
  height: number
  cell: number
}

export interface BoxSumParams {
  source: Float32Array
  width: number
  height: number
  radius: number
}

interface BoxRowParams {
  source: Float32Array
  tmp: Float32Array
  width: number
  height: number
  radius: number
}

interface SeedColumnParams {
  tmp: Float32Array
  width: number
  height: number
  radius: number
}

interface BoxColumnParams {
  tmp: Float32Array
  column: Float64Array
  out: Float32Array
  width: number
  height: number
  radius: number
}

interface DistanceParams {
  mask: Uint8Array
  width: number
  height: number
}

export interface SampleCellsParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  alpha: Uint8Array
  width: number
  height: number
  grid: LightGrid
}

export interface SampledCells {
  source: ChannelTracks
  difference: ChannelTracks
  isArea: Uint8Array
  isSupport: Uint8Array
}

interface CellAccumulator {
  source: [number, number, number]
  model: [number, number, number]
  count: number
  areaCount: number
  supportCount: number
}

interface AccumulatePixelParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  alpha: Uint8Array
  accumulator: CellAccumulator
  index: number
}

interface SampleCellParams extends SampleCellsParams {
  cellX: number
  cellY: number
}

interface WriteCellParams {
  accumulator: CellAccumulator
  index: number
  sourceTracks: ChannelTracks
  deltaTracks: ChannelTracks
  isArea: Uint8Array
  isSupport: Uint8Array
}

function boxSumRows(params: BoxRowParams): void {
  const { source, tmp, width, height, radius } = params

  for (let y = 0; y < height; y += 1) {
    const offset = y * width
    const limit = Math.min(radius, width)
    let sum = 0

    for (let x = 0; x < limit; x += 1) {
      sum += floatAt(source, offset + x)
    }

    for (let x = 0; x < width; x += 1) {
      if (x + radius < width) {
        sum += floatAt(source, offset + x + radius)
      }

      if (x - radius - 1 >= 0) {
        sum -= floatAt(source, offset + x - radius - 1)
      }

      tmp[offset + x] = sum
    }
  }
}

function seedColumn(params: SeedColumnParams): Float64Array {
  const { tmp, width, height, radius } = params
  const column = new Float64Array(width)
  const limit = Math.min(radius, height)

  for (let y = 0; y < limit; y += 1) {
    for (let x = 0; x < width; x += 1) {
      column[x] = (column[x] ?? 0) + floatAt(tmp, y * width + x)
    }
  }

  return column
}

function boxSumColumns(params: BoxColumnParams): void {
  const { tmp, column, out, width, height, radius } = params

  for (let y = 0; y < height; y += 1) {
    const add = (y + radius) * width
    const sub = (y - radius - 1) * width

    for (let x = 0; x < width; x += 1) {
      let value = column[x] ?? 0

      if (y + radius < height) {
        value += floatAt(tmp, add + x)
      }

      if (y - radius - 1 >= 0) {
        value -= floatAt(tmp, sub + x)
      }

      column[x] = value
      out[y * width + x] = value
    }
  }
}

export function boxSum(params: BoxSumParams): Float32Array {
  const { source, width, height, radius } = params
  const tmp = new Float32Array(width * height)
  const out = new Float32Array(width * height)

  boxSumRows({ source, tmp, width, height, radius })

  const column = seedColumn({ tmp, width, height, radius })

  boxSumColumns({ tmp, column, out, width, height, radius })

  return out
}

export function distances(params: DistanceParams): Float64Array {
  const { mask, width, height } = params

  return maskBorderDistances({
    alpha: mask,
    width,
    height,
    box: { left: 0, top: 0, width, height },
  })
}

function createChannelTracks(size: number): ChannelTracks {
  return [new Float32Array(size), new Float32Array(size), new Float32Array(size)]
}

function accumulatePixel(params: AccumulatePixelParams): void {
  const { source, model, area, alpha, accumulator, index } = params
  const offset = index * 4

  accumulator.count += 1

  if (byteAt(area, index) > 127) {
    accumulator.areaCount += 1
  }

  if (byteAt(alpha, index) > 127) {
    accumulator.supportCount += 1
  }

  for (let channel = 0; channel < 3; channel += 1) {
    accumulator.source[channel] =
      (accumulator.source[channel] ?? 0) + byteAt(source.data, offset + channel)

    accumulator.model[channel] =
      (accumulator.model[channel] ?? 0) + byteAt(model.data, offset + channel)
  }
}

function sampleCell(params: SampleCellParams): CellAccumulator {
  const { source, model, area, alpha, width, height, grid, cellX, cellY } = params

  const accumulator: CellAccumulator = {
    source: [0, 0, 0],
    model: [0, 0, 0],
    count: 0,
    areaCount: 0,
    supportCount: 0,
  }

  const yStart = (cellY + grid.top) * grid.cell
  const yEnd = Math.min(height, (cellY + grid.top + 1) * grid.cell)
  const xStart = (cellX + grid.left) * grid.cell
  const xEnd = Math.min(width, (cellX + grid.left + 1) * grid.cell)

  for (let yy = yStart; yy < yEnd; yy += 1) {
    for (let xx = xStart; xx < xEnd; xx += 1) {
      accumulatePixel({ source, model, area, alpha, accumulator, index: yy * width + xx })
    }
  }

  return accumulator
}

function writeCell(params: WriteCellParams): void {
  const { accumulator, index, sourceTracks, deltaTracks, isArea, isSupport } = params
  const { count } = accumulator

  for (const [channel, track] of sourceTracks.entries()) {
    const deltaTrack = deltaTracks[channel]

    if (isNil(deltaTrack)) {
      continue
    }

    const sourceSum = accumulator.source[channel] ?? 0
    const modelSum = accumulator.model[channel] ?? 0

    track[index] = sourceSum / count / 255
    deltaTrack[index] = (modelSum - sourceSum) / count / 255
  }

  if (accumulator.areaCount * 2 > count) {
    isArea[index] = 1
  } else {
    isArea[index] = 0
  }

  if (accumulator.supportCount * 2 > count) {
    isSupport[index] = 1
  } else {
    isSupport[index] = 0
  }
}

export function sampleCells(params: SampleCellsParams): SampledCells {
  const { grid } = params
  const size = grid.width * grid.height
  const sourceTracks = createChannelTracks(size)
  const deltaTracks = createChannelTracks(size)
  const isArea = new Uint8Array(size)
  const isSupport = new Uint8Array(size)

  for (let y = 0; y < grid.height; y += 1) {
    for (let x = 0; x < grid.width; x += 1) {
      const index = y * grid.width + x
      const accumulator = sampleCell({ ...params, cellX: x, cellY: y })

      writeCell({ accumulator, index, sourceTracks, deltaTracks, isArea, isSupport })
    }
  }

  return { source: sourceTracks, difference: deltaTracks, isArea, isSupport }
}
