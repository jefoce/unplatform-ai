'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { RESTORE_KINDS, restoreDownloadIdsFor } from '@/core/tools/restore'
import type { ToolKind } from '@/core/tools/tool-kind'
import { RESTORE_KIND_SPEC } from '@/core/tools/tool-option-choice-specs'
import { FOCUS_SPEC } from '@/core/tools/tool-option-number-specs'
import {
  defaultOptionValues,
  extraToolOptions,
  numberRangeOf,
} from '@/core/tools/tool-option-resolve'
import type {
  ToolChoiceSpec,
  ToolNumberSpec,
  ToolOptionValue,
} from '@/core/tools/tool-option-spec-types'
import { toolEngineKey, toolOptionSpecs } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { withToolInputs } from '@/features/shared/tool-bar-body'
import { useRestoreOptionSources } from '@/features/tools/restore-options'
import { isRestoreSource, pickToolSource } from '@/features/tools/tool-sources'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import { type ToolSources, useToolSources } from '@/features/tools/use-tool-sources'

import { sourcesForTool } from '../generate/tool-bar-sources'
import { useVideoToolModeStore } from './video-tool-mode-store'

interface KindedSpec {
  kind: 'choice' | 'number'
}

export interface NumberRangeView {
  min: number
  max: number
  step: number
  defaultValue: number | null
}

interface UseVideoToolSettingsParams {
  toolKind: ToolKind
}

interface SelectVideoModelParams {
  key: string
  list: ToolAvailabilityEntry[]
  onSourceChange: (source: ToolAvailabilityEntry | null) => void
  onPatch: (patch: Record<string, unknown>) => void
}

function selectVideoModel(params: SelectVideoModelParams): void {
  const { key, list, onSourceChange, onPatch } = params
  const picked = pickToolSource({ sources: list, sourceKey: key })

  onSourceChange(picked)

  if (!isNil(picked) && isRestoreSource(picked)) {
    const { tier } = picked

    if (isOneOf(RESTORE_KINDS, tier)) {
      onPatch(RESTORE_KIND_SPEC.inputPatch(tier))

      return
    }

    onPatch(RESTORE_KIND_SPEC.inputPatch(RESTORE_KIND_SPEC.defaultValue))
  }
}

function isChoiceSpec(spec: KindedSpec): spec is ToolChoiceSpec {
  return spec.kind === 'choice'
}

function isNumberSpec(spec: KindedSpec): spec is ToolNumberSpec {
  return spec.kind === 'number'
}

function choiceSpecsFor(specs: readonly KindedSpec[], toolKind: ToolKind): ToolChoiceSpec[] {
  return specs.filter(isChoiceSpec).filter((spec) => {
    return toolKind !== 'restore' || spec.id !== RESTORE_KIND_SPEC.id
  })
}

interface ToolModelIdsParams {
  modelIds: string[]
  toolKind: ToolKind
}

function toolModelIds(params: ToolModelIdsParams): string[] {
  const { modelIds, toolKind } = params

  if (toolKind !== 'restore') {
    return modelIds
  }

  const ids: string[] = []

  for (const modelId of modelIds) {
    ids.push(...restoreDownloadIdsFor(modelId))
  }

  return ids
}

function strengthPatchOf(
  specs: readonly ToolNumberSpec[],
  value: ToolOptionValue,
): Record<string, unknown> | null {
  const spec = specs.find((candidate) => {
    return candidate.id === 'strength'
  })

  if (isNil(spec)) {
    return null
  }

  return spec.inputPatch(Number(value))
}

type ToolOptionValues = Record<string, ToolOptionValue>

type OptionValuesBySource = Record<string, ToolOptionValues>

interface ExtraValuesParams {
  extraOptions: UpaiToolOption[]
  optionValuesBySource: OptionValuesBySource
  sourceKey: string
}

function extraValuesOf(params: ExtraValuesParams): Record<string, ToolOptionValue> {
  const { extraOptions, optionValuesBySource, sourceKey } = params

  return {
    ...defaultOptionValues(extraOptions),
    ...(optionValuesBySource[sourceKey] ?? {}),
  }
}

interface UseVideoToolListParams {
  sources: ToolSources
  toolKind: ToolKind
}

function useVideoToolList(params: UseVideoToolListParams): ToolAvailabilityEntry[] {
  const { sources, toolKind } = params
  const baseList = sourcesForTool(sources, toolKind)

  return useRestoreOptionSources({
    sources: baseList,
    media: 'video',
    hasColor: false,
    isEnabled: toolKind === 'restore',
  })
}

export function strengthOptionOf(
  spec: ToolNumberSpec,
  source: ToolAvailabilityEntry | null,
): UpaiToolOption {
  const range = numberRangeOf(spec, source)

  return {
    name: spec.id,
    kind: 'number',
    label: spec.label,
    min: range.min,
    max: range.max,
    step: range.step,
    default: range.defaultValue ?? undefined,
  }
}

export function focusRangeOf(source: ToolAvailabilityEntry | null): NumberRangeView {
  return numberRangeOf(FOCUS_SPEC, source)
}

/**
 * State and handlers shared by the video tool settings row.
 */
export function useVideoToolSettings(params: UseVideoToolSettingsParams) {
  const { toolKind } = params
  const sources = useToolSources('video')
  const download = useToolModelDownload()

  const inputs = useVideoToolModeStore((state) => {
    return state.inputs
  })

  const source = useVideoToolModeStore((state) => {
    return state.source
  })

  const optionValuesBySource = useVideoToolModeStore((state) => {
    return state.optionValuesBySource
  })

  const setInputs = useVideoToolModeStore((state) => {
    return state.setInputs
  })

  const setSource = useVideoToolModeStore((state) => {
    return state.setSource
  })

  const setOptionValue = useVideoToolModeStore((state) => {
    return state.setOptionValue
  })

  const list = useVideoToolList({ sources, toolKind })

  const shownSource = source ?? pickToolSource({ sources: list, sourceKey: null })
  const sourceKey = toolEngineKey(source)
  const specs = toolOptionSpecs(toolKind)

  const choiceSpecs = choiceSpecsFor(specs, toolKind)

  const numberSpecs = specs.filter(isNumberSpec)
  const extraOptions = extraToolOptions(toolKind, source)

  const extraValues = extraValuesOf({ extraOptions, optionValuesBySource, sourceKey })

  const handlePatch = (patch: Record<string, unknown>): void => {
    if (isNil(inputs)) {
      return
    }

    setInputs(withToolInputs(inputs, patch))
  }

  const handleModelSelect = (key: string): void => {
    selectVideoModel({ key, list, onSourceChange: setSource, onPatch: handlePatch })
  }

  const handlePick = (spec: ToolChoiceSpec, value: string): void => {
    handlePatch(spec.inputPatch(value))
  }

  const handleStrength = (_name: string, value: ToolOptionValue): void => {
    const patch = strengthPatchOf(numberSpecs, value)

    if (!isNil(patch)) {
      handlePatch(patch)
    }
  }

  const handleFocus = (value: number): void => {
    handlePatch(FOCUS_SPEC.inputPatch(value))
  }

  const handleAutoFocus = (): void => {
    handlePatch({ focus: undefined })
  }

  const handleOptionChange = (name: string, value: ToolOptionValue): void => {
    setOptionValue({ sourceKey, name, value })
  }

  const handleDownloadModels = (modelIds: string[]): void => {
    download.openFor(toolModelIds({ modelIds, toolKind }))
  }

  return {
    inputs,
    source,
    shownSource,
    list,
    download,
    handleDownloadModels,
    choiceSpecs,
    numberSpecs,
    extraOptions,
    extraValues,
    handleModelSelect,
    handlePick,
    handleStrength,
    handleFocus,
    handleAutoFocus,
    handleOptionChange,
  }
}
