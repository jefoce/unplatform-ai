import { isNil, isString } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { builtinModelName, builtinModelTier } from '../models/model-names'
import { defaultModelIdForToolRole, modelTierLabel } from '../models/model-types'
import type { CleanUpEngine } from './clean-up'
import { DEPTH_MAP_DETAIL_LABELS } from './depth-map'
import { restoreKindLabel } from './restore'
import type { SmoothMotionMode } from './smooth-motion'
import { toolLabelForRole } from './tool-catalog'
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
  role: ToolRole
  engine: ToolEngine
  inputs: ToolInputs
  modelId: string | null
  endpointId: string | null
}

export interface ToolSettingsParams {
  role: ToolRole
  engine: ToolEngine
  inputs: ToolInputs
  modelId: string | null
  engineLabel: string
  fps: number | null
  resultSize: PixelSize | null
}

interface ModelLabelParams {
  role: ToolRole
  engine: ToolEngine
  inputs: ToolInputs
  modelId: string | null
}

/**
 * Model id a role carries in its inputs.
 * Roles without a model setting return null.
 */
export function toolModelIdOf(inputs: ToolInputs): string | null {
  if (!('modelId' in inputs) || isNil(inputs.modelId)) {
    return null
  }

  return inputs.modelId
}

function cleanUpEngineLabel(engine: CleanUpEngine | 'unknown'): string {
  if (engine === 'unknown') {
    return 'Unknown'
  }

  if (isString(engine)) {
    if (engine === 'fast') {
      return 'Fast'
    }

    return 'Quality'
  }

  return engine.custom
}

/**
 * Model shown for a role without a built-in pack, from the tool setting it runs.
 */
function defaultModelLabel(role: ToolRole, inputs: ToolInputs): string {
  if (role === 'restore' && 'kind' in inputs) {
    return restoreKindLabel(inputs.kind)
  }

  if (role === 'clean_up' && 'engine' in inputs) {
    return cleanUpEngineLabel(inputs.engine)
  }

  return toolLabelForRole(role)
}

/**
 * Model part of the engine line and the model badge.
 * A built-in pack resolves by tier then name, then by the role default.
 */
function resolveModelLabel(params: ModelLabelParams): string {
  const candidate = params.modelId ?? toolModelIdOf(params.inputs)

  if (params.engine === 'custom') {
    if (isNil(candidate)) {
      return 'Custom'
    }

    return candidate
  }

  let id = candidate

  if (isNil(id) || id === 'builtin') {
    id = defaultModelIdForToolRole(params.role)
  }

  if (isNil(id)) {
    return defaultModelLabel(params.role, params.inputs)
  }

  const tier = modelTierLabel(builtinModelTier(id))

  if (!isNil(tier)) {
    return tier
  }

  return builtinModelName(id)
}

/**
 * Header line for a tool item, the engine and its model.
 * Custom engines name their endpoint, built-in packs stay local.
 */
export function toolEngineLine(params: ToolEngineParams): ToolEngineLine {
  const { engine, endpointId } = params
  const model = resolveModelLabel(params)

  if (engine === 'unknown') {
    return { engine: 'Unknown', model, endpoint: null }
  }

  if (engine === 'custom') {
    return { engine: 'ComfyUI', model, endpoint: endpointId }
  }

  return { engine: 'Local', model: `Local · ${model}`, endpoint: null }
}

function modelChips(params: ToolSettingsParams): ToolSettingChip[] {
  return [{ key: 'model', label: resolveModelLabel(params) }]
}

function smoothFactorLabel(mode: SmoothMotionMode | 'unknown'): string {
  if (mode === 'unknown') {
    return 'Unknown'
  }

  if (mode === 'slow') {
    return 'Slow'
  }

  return mode
}

function upscaleChips(params: ToolSettingsParams): ToolSettingChip[] {
  const { inputs } = params
  const chips = modelChips(params)

  if ('scale' in inputs) {
    chips.push({ key: 'target', label: `${String(inputs.scale)}x` })
  }

  if (!isNil(params.resultSize)) {
    const { width, height } = params.resultSize

    chips.push({ key: 'size', label: `${String(width)}×${String(height)}` })
  }

  return chips
}

function smoothChips(mode: SmoothMotionMode | 'unknown', fps: number | null): ToolSettingChip[] {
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

function blurChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('strength' in params.inputs)) {
    return []
  }

  return [{ key: 'strength', label: `${String(Math.round(params.inputs.strength))}%` }]
}

function gradeChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('strength' in params.inputs)) {
    return []
  }

  return [{ key: 'strength', label: `Strength ${String(Math.round(params.inputs.strength))}%` }]
}

function smoothMotionChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('mode' in params.inputs)) {
    return []
  }

  return smoothChips(params.inputs.mode, params.fps)
}

function depthMapChips(params: ToolSettingsParams): ToolSettingChip[] {
  if (!('detail' in params.inputs) || !('invert' in params.inputs)) {
    return []
  }

  const detail =
    params.inputs.detail === 'unknown' ? 'Unknown' : DEPTH_MAP_DETAIL_LABELS[params.inputs.detail]

  const isNearDark = params.inputs.invert
  const invertLabel = isNearDark ? 'Near dark' : 'Near bright'

  return [
    { key: 'detail', label: detail },
    { key: 'invert', label: invertLabel },
  ]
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

function unknownChips(): ToolSettingChip[] {
  return []
}

const CHIP_BUILDERS: Record<ToolRole, ChipBuilder> = {
  upscale: upscaleChips,
  upscale_video: upscaleChips,
  remove_background: engineChips,
  remove_background_video: engineChips,
  clean_up: cleanUpChips,
  restore: modelChips,
  restore_video: modelChips,
  blur_background: blurChips,
  smooth_motion: smoothMotionChips,
  depth_map: depthMapChips,
  depth_map_video: depthMapChips,
  grade: gradeChips,
  grade_video: gradeChips,
  segment: modelChips,
  mask_apply: maskChips,
  inpaint: engineChips,
  unknown: unknownChips,
}

/**
 * Settings badges for one tool item, same style as the generation params.
 * Every role returns its own chips, a role without settings returns none.
 */
export function toolSettingChips(params: ToolSettingsParams): ToolSettingChip[] {
  return CHIP_BUILDERS[params.role](params)
}
