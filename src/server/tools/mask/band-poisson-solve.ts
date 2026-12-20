import 'server-only'

import { type BandPixel, effectiveWeight, type PixelBounds } from './band-blend'
import type { RgbaPixels } from './pixels'

const MAX_ITERATIONS = 400
const TOLERANCE = 0.01
const OMEGA = 1.7

export const BAND_CHANNELS = 3
const MISSING = -2

const NEIGHBOR_OFFSETS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

export interface SolveState {
  pixels: BandPixel[]
  map: Int32Array
  mapWidth: number
  bounds: PixelBounds
  neighbors: Int32Array
  degree: Uint8Array
  rhs: Float64Array
  values: Float64Array
}

interface BoundaryValueParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  index: number
  channel: number
}

interface NeighborIdParams {
  state: SolveState
  x: number
  y: number
  width: number
  height: number
}

interface NeighborWeightParams {
  alpha: Uint8Array
  model: RgbaPixels
  pixel: BandPixel
  qIndex: number
}

interface AccumulateNeighborParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  state: SolveState
  pixel: BandPixel
  pixelId: number
  slot: number
  dx: number
  dy: number
  width: number
  height: number
}

interface AccumulateChannelParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  state: SolveState
  pixel: BandPixel
  pixelId: number
  qIndex: number
  weight: number
  id: number
  channel: number
}

interface BuildStateParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  pixels: BandPixel[]
  bounds: PixelBounds
}

interface RelaxParams {
  state: SolveState
  id: number
  degree: number
}

interface RelaxChannelParams extends RelaxParams {
  channel: number
}

function valueAt(values: Float64Array, index: number): number {
  return values[index] ?? 0
}

function boundaryValue(params: BoundaryValueParams): number {
  const { source, model, alpha, index, channel } = params
  const weight = effectiveWeight({ alpha, model, index })
  const sourceValue = source.data[index * 4 + channel] ?? 0
  const modelValue = model.data[index * 4 + channel] ?? 0

  return sourceValue + (modelValue - sourceValue) * weight
}

function neighborId(params: NeighborIdParams): number {
  const { state, x, y, width, height } = params

  if (x < 0 || y < 0 || x >= width || y >= height) {
    return MISSING
  }

  const isInBounds =
    x >= state.bounds.left &&
    x <= state.bounds.right &&
    y >= state.bounds.top &&
    y <= state.bounds.bottom

  if (!isInBounds) {
    return -1
  }

  return state.map[(y - state.bounds.top) * state.mapWidth + (x - state.bounds.left)] ?? -1
}

function neighborWeight(params: NeighborWeightParams): number {
  const { alpha, model, pixel, qIndex } = params
  const pIndex = pixel.offset / 4
  const maskWeight = Math.min(alpha[pIndex] ?? 0, alpha[qIndex] ?? 0) / 255
  const qOffset = qIndex * 4

  const layerWeight =
    Math.min(model.data[pixel.offset + 3] ?? 255, model.data[qOffset + 3] ?? 255) / 255

  return maskWeight * layerWeight
}

function accumulateChannel(params: AccumulateChannelParams): void {
  const { source, model, alpha, state, pixel, pixelId, qIndex, weight, id, channel } = params
  const qOffset = qIndex * 4

  const sourceGradient =
    (source.data[pixel.offset + channel] ?? 0) - (source.data[qOffset + channel] ?? 0)

  const modelGradient =
    (model.data[pixel.offset + channel] ?? 0) - (model.data[qOffset + channel] ?? 0)

  const gradient = sourceGradient + (modelGradient - sourceGradient) * weight
  let boundary = 0

  if (id < 0) {
    boundary = boundaryValue({ source, model, alpha, index: qIndex, channel })
  }

  const position = pixelId * BAND_CHANNELS + channel

  state.rhs[position] = valueAt(state.rhs, position) + gradient + boundary
}

function accumulateNeighbor(params: AccumulateNeighborParams): void {
  const { source, model, alpha, state, pixel, pixelId, slot, dx, dy, width, height } = params
  const qx = pixel.x + dx
  const qy = pixel.y + dy
  const id = neighborId({ state, x: qx, y: qy, width, height })

  if (id === MISSING) {
    return
  }

  const qIndex = qy * width + qx
  const weight = neighborWeight({ alpha, model, pixel, qIndex })
  const neighbor = id < 0 ? state.pixels.length : id

  state.degree[pixelId] = (state.degree[pixelId] ?? 0) + 1
  state.neighbors[pixelId * 4 + slot] = neighbor

  for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
    accumulateChannel({
      source,
      model,
      alpha,
      state,
      pixel,
      pixelId,
      qIndex,
      weight,
      id,
      channel,
    })
  }
}

export function buildSolveState(params: BuildStateParams): SolveState {
  const { source, model, alpha, pixels, bounds } = params
  const mapWidth = bounds.right - bounds.left + 1
  const mapHeight = bounds.bottom - bounds.top + 1
  const sentinel = pixels.length

  const state: SolveState = {
    pixels,
    map: new Int32Array(mapWidth * mapHeight).fill(-1),
    mapWidth,
    bounds,
    neighbors: new Int32Array(pixels.length * 4).fill(sentinel),
    degree: new Uint8Array(pixels.length),
    rhs: new Float64Array((sentinel + 1) * BAND_CHANNELS),
    values: new Float64Array((sentinel + 1) * BAND_CHANNELS),
  }

  for (const [id, pixel] of pixels.entries()) {
    state.map[(pixel.y - bounds.top) * mapWidth + (pixel.x - bounds.left)] = id

    for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
      state.values[id * BAND_CHANNELS + channel] = boundaryValue({
        source,
        model,
        alpha,
        index: pixel.offset / 4,
        channel,
      })
    }
  }

  for (const [id, pixel] of pixels.entries()) {
    for (const [slot, offset] of NEIGHBOR_OFFSETS.entries()) {
      accumulateNeighbor({
        source,
        model,
        alpha,
        state,
        pixel,
        pixelId: id,
        slot,
        dx: offset[0],
        dy: offset[1],
        width: source.width,
        height: source.height,
      })
    }
  }

  return state
}

function relaxChannel(params: RelaxChannelParams): number {
  const { state, id, degree, channel } = params
  const base = id * 4

  const sum =
    valueAt(state.rhs, id * BAND_CHANNELS + channel) +
    valueAt(state.values, (state.neighbors[base] ?? 0) * BAND_CHANNELS + channel) +
    valueAt(state.values, (state.neighbors[base + 1] ?? 0) * BAND_CHANNELS + channel) +
    valueAt(state.values, (state.neighbors[base + 2] ?? 0) * BAND_CHANNELS + channel) +
    valueAt(state.values, (state.neighbors[base + 3] ?? 0) * BAND_CHANNELS + channel)

  const position = id * BAND_CHANNELS + channel
  const target = sum / degree
  const current = valueAt(state.values, position)
  const next = current + OMEGA * (target - current)

  state.values[position] = next

  return Math.abs(next - current)
}

export function solveState(state: SolveState): void {
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    let maxDelta = 0

    for (let id = 0; id < state.pixels.length; id += 1) {
      const degree = state.degree[id] ?? 0

      if (degree === 0) {
        continue
      }

      for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
        maxDelta = Math.max(maxDelta, relaxChannel({ state, id, degree, channel }))
      }
    }

    if (maxDelta < TOLERANCE) {
      return
    }
  }
}
