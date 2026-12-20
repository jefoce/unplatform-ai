import 'server-only'

import { isNil } from 'lodash-es'

import {
  type BandBlendParams,
  bandBounds,
  type BandPixel,
  collectBandPixels,
  effectiveWeight,
  isBandValue,
  type PixelBounds,
  solveIsEmpty,
} from './band-blend'
import { buildHalfScene, HALF_SCALE, halfRect, type HalfScene } from './band-poisson-scene'
import { BAND_CHANNELS, buildSolveState, type SolveState, solveState } from './band-poisson-solve'
import type { RgbaPixels } from './pixels'

interface CorrectionParams {
  scene: HalfScene
  state: SolveState
  pixels: BandPixel[]
}

interface CorrectionAtParams {
  model: RgbaPixels
  alpha: Uint8Array
  source: RgbaPixels
  index: number
  channel: number
  state: SolveState
  id: number
}

interface CorrectionResult {
  ids: Int32Array
  values: Float32Array
}

interface UpsampleParams {
  scene: HalfScene
  out: Buffer
  ids: Int32Array
  correction: Float32Array
  bounds: PixelBounds
  model: RgbaPixels
  geometric: Uint8Array
  sourceWidth: number
}

interface CellCorrectionParams {
  ids: Int32Array
  values: Float32Array
  x: number
  y: number
  width: number
  height: number
  channel: number
}

interface SampleCorrectionParams {
  ids: Int32Array
  values: Float32Array
  fx: number
  fy: number
  width: number
  height: number
  channel: number
}

interface HalfSolveParams {
  params: BandBlendParams
  out: Buffer
  bounds: PixelBounds
}

function correctionAt(params: CorrectionAtParams): number {
  const { model, alpha, source, index, channel, state, id } = params
  const position = id * BAND_CHANNELS + channel
  const value = state.values[position] ?? 0
  const weight = effectiveWeight({ alpha, model, index })
  const offset = index * 4 + channel
  const sourceValue = source.data[offset] ?? 0
  const modelValue = model.data[offset] ?? 0
  const base = sourceValue + (modelValue - sourceValue) * weight

  return value - base
}

function buildCorrections(params: CorrectionParams): CorrectionResult {
  const { scene, state, pixels } = params
  const ids = new Int32Array(scene.width * scene.height).fill(-1)
  const values = new Float32Array(pixels.length * BAND_CHANNELS)

  for (const [id, pixel] of pixels.entries()) {
    ids[pixel.y * scene.width + pixel.x] = id

    for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
      values[id * BAND_CHANNELS + channel] = correctionAt({
        model: scene.model,
        alpha: scene.alpha,
        source: scene.source,
        index: pixel.y * scene.width + pixel.x,
        channel,
        state,
        id,
      })
    }
  }

  return { ids, values }
}

function cellCorrection(params: CellCorrectionParams): number {
  const { ids, values, x, y, width, height, channel } = params

  if (x < 0 || y < 0 || x >= width || y >= height) {
    return 0
  }

  const id = ids[y * width + x] ?? -1

  if (id < 0) {
    return 0
  }

  return values[id * BAND_CHANNELS + channel] ?? 0
}

function sampleCorrection(params: SampleCorrectionParams): number {
  const { ids, values, fx, fy, width, height, channel } = params
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  const tx = fx - x0
  const ty = fy - y0
  const topLeft = cellCorrection({ ids, values, x: x0, y: y0, width, height, channel })
  const topRight = cellCorrection({ ids, values, x: x0 + 1, y: y0, width, height, channel })
  const bottomLeft = cellCorrection({ ids, values, x: x0, y: y0 + 1, width, height, channel })
  const bottomRight = cellCorrection({ ids, values, x: x0 + 1, y: y0 + 1, width, height, channel })
  const top = topLeft + (topRight - topLeft) * tx
  const bottom = bottomLeft + (bottomRight - bottomLeft) * tx

  return top + (bottom - top) * ty
}

function upsampleCorrections(params: UpsampleParams): void {
  const { scene, out, ids, correction, bounds, model, geometric, sourceWidth } = params

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const index = y * sourceWidth + x
      const isBandMask = isBandValue(geometric[index] ?? 0)
      const hasModel = (model.data[index * 4 + 3] ?? 255) > 0

      if (!isBandMask || !hasModel) {
        continue
      }

      const fx = (x - scene.rect.left) / HALF_SCALE
      const fy = (y - scene.rect.top) / HALF_SCALE
      const offset = index * 4

      for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
        const delta = sampleCorrection({
          ids,
          values: correction,
          fx,
          fy,
          width: scene.width,
          height: scene.height,
          channel,
        })

        const base = out[offset + channel] ?? 0

        out[offset + channel] = Math.max(0, Math.min(255, Math.round(base + delta)))
      }
    }
  }
}

export function solveBandHalfRes(params: HalfSolveParams): Buffer | null {
  const { params: blend, out, bounds } = params
  const { source, model, alpha, geometric } = blend
  const { width, height } = source
  const rect = halfRect({ bounds, width, height })
  const cropWidth = rect.right - rect.left
  const cropHeight = rect.bottom - rect.top

  const scene = buildHalfScene({
    params: { source, model, alpha, geometric, rect },
    width: Math.ceil(cropWidth / HALF_SCALE),
    height: Math.ceil(cropHeight / HALF_SCALE),
  })

  const halfBounds = bandBounds({
    geometric: scene.geometric,
    width: scene.width,
    height: scene.height,
  })

  if (isNil(halfBounds)) {
    return null
  }

  const pixels = collectBandPixels({
    geometric: scene.geometric,
    model: scene.model,
    width: scene.width,
    bounds: halfBounds,
  }).filter((pixel) => {
    return isBandValue(scene.alpha[pixel.offset / 4] ?? 0)
  })

  if (solveIsEmpty(pixels)) {
    return null
  }

  const state = buildSolveState({
    source: scene.source,
    model: scene.model,
    alpha: scene.alpha,
    pixels,
    bounds: halfBounds,
  })

  solveState(state)

  const { ids, values } = buildCorrections({ scene, state, pixels })

  upsampleCorrections({
    scene,
    out,
    ids,
    correction: values,
    bounds,
    model,
    geometric,
    sourceWidth: width,
  })

  return out
}
