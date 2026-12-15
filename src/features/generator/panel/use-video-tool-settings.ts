'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { RESTORE_KINDS } from '@/core/tools/restore'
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
import { pickToolSource } from '@/features/tools/tool-sources'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useToolSources } from '@/features/tools/use-tool-sources'

import { withToolInputs } from '../generate/tool-bar-body'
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

  if (!isNil(picked) && isOneOf(RESTORE_KINDS, picked.tier)) {
    onPatch(RESTORE_KIND_SPEC.inputPatch(picked.tier))
  }
}

function isChoiceSpec(spec: KindedSpec): spec is ToolChoiceSpec {
  return spec.kind === 'choice'
}

function isNumberSpec(spec: KindedSpec): spec is ToolNumberSpec {
  return spec.kind === 'number'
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

  const list = sourcesForTool(sources, toolKind)
  const shownSource = source ?? pickToolSource({ sources: list, sourceKey: null })
  const sourceKey = toolEngineKey(source)
  const specs = toolOptionSpecs(toolKind)
  const choiceSpecs = specs.filter(isChoiceSpec)
  const numberSpecs = specs.filter(isNumberSpec)
  const extraOptions = extraToolOptions(toolKind, source)

  const extraValues = {
    ...defaultOptionValues(extraOptions),
    ...(optionValuesBySource[sourceKey] ?? {}),
  }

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
    const spec = numberSpecs.find((candidate) => {
      return candidate.id === 'strength'
    })

    if (!isNil(spec)) {
      handlePatch(spec.inputPatch(Number(value)))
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

  return {
    inputs,
    source,
    shownSource,
    list,
    download,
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
