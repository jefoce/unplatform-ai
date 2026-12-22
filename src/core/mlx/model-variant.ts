import { isNil } from 'lodash-es'

import { MLX_ENDPOINT_ID } from '../endpoints'
import { customPresetPrefix } from '../presets/custom'
import type { UpaiSizeMap } from '../protocol/upai'
import type { MlxInstalledModel } from './installed-model'
import { modelPresetOf } from './model-options'
import { sizeTableOf } from './sizes'
import type { MlxSize, MlxUserPreset } from './user-preset'

/** One picker entry: a model, alone or with one of the user's presets. */
export interface MlxVariant {
  model: MlxInstalledModel
  preset: MlxUserPreset | null
}

/** A model id never holds two dashes in a row. */
const PRESET_SEPARATOR = '--'

export function variantIdOf(variant: MlxVariant): string {
  const { model, preset } = variant

  if (isNil(preset)) {
    return model.id
  }

  return `${model.id}${PRESET_SEPARATOR}${preset.id}`
}

/** Id the engine knows, from a picker id. Null for a model that runs elsewhere. */
export function mlxVariantIdOf(presetId: string): string | null {
  const prefix = customPresetPrefix(MLX_ENDPOINT_ID)

  if (!presetId.startsWith(prefix)) {
    return null
  }

  return presetId.slice(prefix.length)
}

export interface VariantRef {
  modelId: string
  presetId: string | null
}

export function parseVariantId(id: string): VariantRef {
  const [modelId = '', presetId] = id.split(PRESET_SEPARATOR)

  return { modelId, presetId: presetId ?? null }
}

export function variantsOf(model: MlxInstalledModel): MlxVariant[] {
  return [null, ...model.presets].map((preset) => {
    return { model, preset }
  })
}

/** Every size of one entry. Memory never hides one: the app warns before the run. */
export function variantSizes(variant: MlxVariant): UpaiSizeMap {
  const { model, preset } = variant
  const own = modelPresetOf(model.base)

  if (!isNil(preset?.size)) {
    return customSizeTable(preset.size)
  }

  if (isNil(own)) {
    return {}
  }

  return sizeTableOf(own)
}

/** An exact size is one resolution with one shape. */
function customSizeTable(size: MlxSize): UpaiSizeMap {
  const { width, height } = size
  const divisor = greatestDivisor(width, height)
  const aspect = `${width / divisor}:${height / divisor}`

  return { [`${width}×${height}`]: { [aspect]: `${width}x${height}` } }
}

function greatestDivisor(a: number, b: number): number {
  if (b === 0) {
    return a
  }

  return greatestDivisor(b, a % b)
}

function parseMlxSize(text: string): MlxSize {
  const [width = 0, height = 0] = text.split('x').map(Number)

  return { width, height }
}

interface VariantSizeParams {
  variant: MlxVariant
  resolution: string
  aspectRatio: string
}

/** Null for a pair the entry does not offer. */
export function variantSize(params: VariantSizeParams): MlxSize | null {
  const { variant, resolution, aspectRatio } = params
  const text = variantSizes(variant)[resolution]?.[aspectRatio]

  if (isNil(text)) {
    return null
  }

  return parseMlxSize(text)
}

export interface VariantSettings {
  steps: number | null
  guidance: number | null
}

/** The user's value first, then the model's own. */
export function variantSettings(variant: MlxVariant): VariantSettings {
  const { model, preset } = variant
  const own = modelPresetOf(model.base)

  return {
    steps: preset?.steps ?? own?.steps ?? null,
    guidance: preset?.guidance ?? own?.guidance ?? null,
  }
}
