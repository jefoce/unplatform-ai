import { isNil, isString } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { builtinModelTier } from '../models/model-names'
import { modelTierLabel } from '../models/model-types'
import type { CleanUpEngine } from './clean-up'
import { restoreKindLabel } from './restore'
import type { SmoothMotionMode } from './smooth-motion'
import type { ToolInputs } from './tool-inputs'
import type { ToolEngine, ToolRole } from './tool-types'

export interface ToolSettingChip {
  key: string
  label: string
}

export interface ToolEngineLine {
  engine: string
  model: string
  endpoint: string | null
}

export interface ToolEngineParams {
  engine: ToolEngine
  modelId: string | null
  endpointId: string | null
}

export interface ToolSettingsParams {
  role: ToolRole
  inputs: ToolInputs
  engineLabel: string
  fps: number | null
  resultSize: PixelSize | null
}

/**
 * Header line for a tool item, the engine and its model.
 * Custom engines name their endpoint, built-in packs stay local.
 */
export function toolEngineLine(params: ToolEngineParams): ToolEngineLine {
  const { engine, modelId, endpointId } = params

  if (engine === 'custom') {
    return { engine: 'ComfyUI', model: `ComfyUI · ${modelId ?? 'Custom'}`, endpoint: endpointId }
  }

  const tier = modelTierLabel(builtinModelTier(modelId))
  const model = tier ?? modelId ?? 'Local'

  return { engine: 'Local', model: `Local · ${model}`, endpoint: null }
}

function modelChipLabel(inputs: ToolInputs): string | null {
  if (!('modelId' in inputs) || isNil(inputs.modelId)) {
    return null
  }

  const tier = modelTierLabel(builtinModelTier(inputs.modelId))

  return tier ?? inputs.modelId
}

function modelChips(inputs: ToolInputs, fallback: string | null): ToolSettingChip[] {
  const label = modelChipLabel(inputs) ?? fallback

  if (isNil(label)) {
    return []
  }

  return [{ key: 'model', label }]
}

function cleanUpEngineLabel(engine: CleanUpEngine): string {
  if (isString(engine)) {
    if (engine === 'fast') {
      return 'Fast'
    }

    return 'Quality'
  }

  return engine.custom
}

function smoothFactorLabel(mode: SmoothMotionMode): string {
  if (mode === 'slow') {
    return 'Slow'
  }

  return mode
}

function upscaleChips(params: ToolSettingsParams): ToolSettingChip[] {
  const { inputs } = params
  const chips = modelChips(inputs, params.engineLabel)

  if ('scale' in inputs) {
    chips.push({ key: 'target', label: `${String(inputs.scale)}x` })
  }

  if (!isNil(params.resultSize)) {
    const { width, height } = params.resultSize

    chips.push({ key: 'size', label: `${String(width)}×${String(height)}` })
  }

  return chips
}

function smoothChips(mode: SmoothMotionMode, fps: number | null): ToolSettingChip[] {
  const chips: ToolSettingChip[] = [{ key: 'factor', label: smoothFactorLabel(mode) }]

  if (!isNil(fps)) {
    chips.push({ key: 'fps', label: `${String(Math.round(fps))} fps` })
  }

  return chips
}

function engineChips(params: ToolSettingsParams): ToolSettingChip[] {
  return [{ key: 'engine', label: params.engineLabel }]
}

function cleanUpChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('engine' in params.inputs)) {
    return []
  }

  return [{ key: 'engine', label: cleanUpEngineLabel(params.inputs.engine) }]
}

function restoreChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('kind' in params.inputs)) {
    return []
  }

  return [{ key: 'model', label: restoreKindLabel(params.inputs.kind) }]
}

function blurChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('strength' in params.inputs)) {
    return []
  }

  return [{ key: 'strength', label: `${String(Math.round(params.inputs.strength))}%` }]
}

function smoothMotionChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('mode' in params.inputs)) {
    return []
  }

  return smoothChips(params.inputs.mode, params.fps)
}

function segmentChips(params: ToolSettingsParams): ToolSettingChip[] {
  return modelChips(params.inputs, null)
}

function maskChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('feather' in params.inputs) || !('grow' in params.inputs)) {
    return []
  }

  return [
    { key: 'feather', label: `Feather ${String(params.inputs.feather)}px` },
    { key: 'grow', label: `Grow ${String(params.inputs.grow)}px` },
  ]
}

type ChipBuilder = (params: ToolSettingsParams) => ToolSettingChip[]

const CHIP_BUILDERS: Partial<Record<ToolRole, ChipBuilder>> = {
  upscale: upscaleChips,
  upscale_video: upscaleChips,
  remove_background: engineChips,
  remove_background_video: engineChips,
  clean_up: cleanUpChips,
  restore: restoreChips,
  blur_background: blurChips,
  smooth_motion: smoothMotionChips,
  segment: segmentChips,
  mask_apply: maskChips,
}

/**
 * Settings badges for one tool item, same style as the generation params.
 * Every role returns its own chips, a role without settings returns none.
 */
export function toolSettingChips(params: ToolSettingsParams): ToolSettingChip[] {
  const builder = CHIP_BUILDERS[params.role]

  if (isNil(builder)) {
    return []
  }

  return builder(params)
}
