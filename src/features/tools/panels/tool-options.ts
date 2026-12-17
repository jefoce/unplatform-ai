import { isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { toolOptionShortName } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'

export type UpscaleScale = 2 | 4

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
    endpointId: null,
    modelId: 'builtin',
    title: 'Built-in',
    kind,
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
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
      return toolOptionShortName(option.name) === name
    }) ?? null
  )
}

export function choiceValuesOf(option: UpaiToolOption | null): string[] {
  return option?.choices ?? []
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
