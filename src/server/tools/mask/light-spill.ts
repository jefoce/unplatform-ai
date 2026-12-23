import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_LIGHT } from '@/core/constants'
import type { MaskLightState } from '@/core/mask/composite-report'

import { alphaSupportBox } from './border-distance'
import { applyField } from './light-apply'
import { fitLightField, measureLightLevel } from './light-coefs'
import { buildSupportFields, buildWeights } from './light-fields'
import { type LightGrid, sampleCells } from './light-grid'
import type { RgbaPixels } from './pixels'
import { floatAt } from './read-at'

export interface LightPlanParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  alpha: Uint8Array
  width: number
  height: number
  marginPx: number
  bandPx: number
}

export interface LightSpillParams extends LightPlanParams {
  base: Buffer
}

export interface LightSpillResult {
  pixels: Buffer
  state: MaskLightState
}

interface UnchangedLightPlan {
  state: 'unchanged'
}

interface SpreadLightPlan {
  state: 'spread'
  field: Float32Array
  grid: LightGrid
}

export type LightPlan = UnchangedLightPlan | SpreadLightPlan

export interface LightRenderParams {
  source: RgbaPixels
  model: RgbaPixels
  field: Float32Array
  grid: LightGrid
  width: number
  height: number
}

interface LightLayout {
  grid: LightGrid
  short: number
  reach: number
  radius: number
}

interface LightLayoutParams {
  area: Uint8Array
  alpha: Uint8Array
  width: number
  height: number
  marginPx: number
}

interface SetWeightsParams {
  field: Float32Array
  modelWeight: Float32Array
  lightWeight: Float32Array
  size: number
}

function resolveLayout(params: LightLayoutParams): LightLayout | null {
  const { area, alpha, width, height, marginPx } = params
  const areaBox = alphaSupportBox({ alpha: area, width, height })

  if (isNil(areaBox)) {
    return null
  }

  const short = Math.min(width, height)
  const cell = Math.max(1, Math.round(short / MASK_LIGHT.cell))

  const reach = Math.min(
    short * MASK_LIGHT.reach,
    Math.min(areaBox.width, areaBox.height) * MASK_LIGHT.reachMask,
  )

  const radius = Math.max(2, Math.round((short * MASK_LIGHT.window) / cell))
  const supportBox = alphaSupportBox({ alpha, width, height }) ?? areaBox
  const pad = Math.ceil(reach + marginPx + radius * cell)

  const left = Math.floor(
    Math.max(0, Math.min(areaBox.left - pad, supportBox.left - radius * cell)) / cell,
  )

  const top = Math.floor(
    Math.max(0, Math.min(areaBox.top - pad, supportBox.top - radius * cell)) / cell,
  )

  const right = Math.ceil(
    Math.min(
      width,
      Math.max(
        areaBox.left + areaBox.width + pad,
        supportBox.left + supportBox.width + radius * cell,
      ),
    ) / cell,
  )

  const bottom = Math.ceil(
    Math.min(
      height,
      Math.max(
        areaBox.top + areaBox.height + pad,
        supportBox.top + supportBox.height + radius * cell,
      ),
    ) / cell,
  )

  const grid: LightGrid = { left, top, width: right - left, height: bottom - top, cell }

  return { grid, short, reach, radius }
}

function setLightChannels(params: SetWeightsParams): void {
  const { field, modelWeight, lightWeight, size } = params

  for (let i = 0; i < size; i += 1) {
    field[i * 14 + 12] = floatAt(modelWeight, i)
    field[i * 14 + 13] = floatAt(lightWeight, i)
  }
}

export function planLightSpill(params: LightPlanParams): LightPlan {
  const { source, model, area, alpha, width, height, marginPx, bandPx } = params
  const layout = resolveLayout({ area, alpha, width, height, marginPx })

  if (isNil(layout)) {
    return { state: 'unchanged' }
  }

  const { grid, short, reach, radius } = layout
  const size = grid.width * grid.height
  const sampled = sampleCells({ source, model, area, alpha, width, height, grid })

  const supportFields = buildSupportFields({
    sampled,
    width: grid.width,
    height: grid.height,
    short,
    cell: grid.cell,
    marginPx,
    bandPx,
    reach,
  })

  const weights = buildWeights({ sampled, width: grid.width, height: grid.height, radius })
  const field = fitLightField({ sampled, weights, grid, radius, size })

  const level = measureLightLevel({
    field,
    sampled,
    sourceTracks: sampled.source,
    weights: weights.weights,
    outsideDistance: supportFields.outsideDistance,
    marginQ: supportFields.marginQ,
    reachQ: supportFields.reachQ,
    size,
  })

  if (level < MASK_LIGHT.gate) {
    return { state: 'unchanged' }
  }

  setLightChannels({
    field,
    modelWeight: supportFields.modelWeight,
    lightWeight: supportFields.lightWeight,
    size,
  })

  return { state: 'spread', field, grid }
}

export function renderLight(params: LightRenderParams): Buffer {
  const { source, model, field, grid, width, height } = params
  const out = Buffer.from(source.data)

  applyField({ out, source, model, field, grid, imageWidth: width, imageHeight: height })

  return out
}

export function spreadLight(params: LightSpillParams): LightSpillResult {
  const { source, model, base, width, height } = params
  const plan = planLightSpill(params)
  const out = Buffer.from(base)

  if (plan.state !== 'spread') {
    return { pixels: out, state: 'unchanged' }
  }

  applyField({
    out,
    source,
    model,
    field: plan.field,
    grid: plan.grid,
    imageWidth: width,
    imageHeight: height,
  })

  return { pixels: out, state: 'spread' }
}
