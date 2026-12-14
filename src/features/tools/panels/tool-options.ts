import { isNil, isString } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { type SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'

export type ToolOptionValue = number | string
export type UpscaleScale = 2 | 4
export type SmoothMode = (typeof SMOOTH_MOTION_MODES)[number]

interface BuiltinSourceParams {
  role: ToolRole
  kind: MediaKind
}

/**
 * Selectable row for the built-in engine of a tool panel.
 */
export function customSourceOf(
  source: ToolAvailabilityEntry | null | undefined,
): ToolAvailabilityEntry | null {
  if (isNil(source) || source.engine !== 'custom') {
    return null
  }

  return source
}

export function builtinToolSource(params: BuiltinSourceParams): ToolAvailabilityEntry {
  const { role, kind } = params

  return {
    role,
    engine: 'builtin',
    provider: null,
    endpointId: null,
    modelId: 'builtin',
    title: 'Built-in',
    kind,
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

/**
 * Model ids to check before a run for a built-in source.
 */
export function builtinModelIdsOf(source: ToolAvailabilityEntry | null): string[] {
  if (source?.engine === 'builtin') {
    return [source.modelId]
  }

  return []
}

export interface NumberOptionRange {
  min: number
  max: number
  step: number
  value: number
}

const SMOOTH_MODE_BY_CHOICE: Record<string, SmoothMode> = {
  x2: '2x',
  x4: '4x',
  slow: 'slow',
}

function optionName(option: UpaiToolOption): string {
  const parts = option.name.split('.')

  return parts.at(-1) ?? option.name
}

/**
 * Tool option by its short name, prefixed names included.
 */
export function toolOptionOf(
  source: ToolAvailabilityEntry | null,
  name: string,
): UpaiToolOption | null {
  if (isNil(source)) {
    return null
  }

  return (
    source.toolOptions.find((option) => {
      return optionName(option) === name
    }) ?? null
  )
}

/**
 * Number from a protocol value, or null when it is not finite.
 */
export function optionNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null
    }

    return value
  }

  if (isString(value)) {
    const parsed = Number(value)

    if (!Number.isFinite(parsed)) {
      return null
    }

    return parsed
  }

  return null
}

export function numberOptionRange(
  option: UpaiToolOption,
  fallback: NumberOptionRange,
): NumberOptionRange {
  const min = option.min ?? fallback.min
  const max = option.max ?? fallback.max
  const step = option.step ?? fallback.step
  const value = optionNumber(option.default) ?? fallback.value

  return { min, max, step, value }
}

export function defaultOptionValues(options: UpaiToolOption[]): Record<string, ToolOptionValue> {
  const values: Record<string, ToolOptionValue> = {}

  for (const option of options) {
    if (option.kind === 'number') {
      const number = optionNumber(option.default)

      if (!isNil(number)) {
        values[option.name] = number
      }

      continue
    }

    const value = option.default

    if (typeof value === 'number' || isString(value)) {
      values[option.name] = value
    }
  }

  return values
}

export function choiceValuesOf(option: UpaiToolOption | null): string[] {
  return option?.choices ?? []
}

export function extraToolOptions(
  source: ToolAvailabilityEntry | null,
  knownNames: readonly string[],
): UpaiToolOption[] {
  if (isNil(source)) {
    return []
  }

  return source.toolOptions.filter((option) => {
    return !knownNames.includes(optionName(option))
  })
}

export function smoothModeOfChoice(choice: string): SmoothMode | null {
  if (!Object.hasOwn(SMOOTH_MODE_BY_CHOICE, choice)) {
    return null
  }

  return SMOOTH_MODE_BY_CHOICE[choice] ?? null
}

export function upscaleScaleOfChoice(choice: string): UpscaleScale | null {
  if (choice === 'x2' || choice === '2') {
    return 2
  }

  if (choice === 'x4' || choice === '4') {
    return 4
  }

  return null
}
