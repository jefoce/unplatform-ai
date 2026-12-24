'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { withToolInputs } from '@/core/tools/normalize-tool-inputs'
import { RESTORE_KINDS } from '@/core/tools/restore'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import {
  EDGE_SPEC,
  RESTORE_KIND_SPEC,
  SCALE_SPEC,
  SMOOTH_MODE_SPEC,
} from '@/core/tools/tool-option-choice-specs'
import { FOCUS_SPEC, STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { isRestoreSource, pickToolSource } from '@/features/tools/tool-sources'

import { depthChipHandlers } from './tool-bar-depth-chip'
import type { ChipSelectors } from './tool-bar-option-chips'

interface UseToolBarOptionActionsParams {
  inputs: ToolInputs | null
  list: ToolAvailabilityEntry[]
  onInputsChange: (inputs: ToolInputs) => void
  onSourceChange: (source: ToolAvailabilityEntry | null) => void
}

/**
 * Input patches and model picking for the prompt bar option chips.
 */
export function useToolBarOptionActions(params: UseToolBarOptionActionsParams) {
  const { inputs, list, onInputsChange, onSourceChange } = params

  const handlePatch = (patch: Record<string, unknown>): void => {
    if (isNil(inputs)) {
      return
    }

    onInputsChange(withToolInputs(inputs, patch))
  }

  const handleModelSelect = (key: string): void => {
    const picked = pickToolSource({ sources: list, sourceKey: key })

    onSourceChange(picked)

    if (!isNil(picked) && isRestoreSource(picked)) {
      const { tier } = picked

      if (isOneOf(RESTORE_KINDS, tier)) {
        handlePatch(RESTORE_KIND_SPEC.inputPatch(tier))

        return
      }

      handlePatch(RESTORE_KIND_SPEC.inputPatch(RESTORE_KIND_SPEC.defaultValue))
    }
  }

  const handleScale = (value: string): void => {
    handlePatch(SCALE_SPEC.inputPatch(value))
  }

  const handleSmooth = (value: string): void => {
    handlePatch(SMOOTH_MODE_SPEC.inputPatch(value))
  }

  const handleEdge = (value: string): void => {
    handlePatch(EDGE_SPEC.inputPatch(value))
  }

  const handleStrength = (value: number): void => {
    handlePatch(STRENGTH_SPEC.inputPatch(value))
  }

  const handleFocus = (value: number): void => {
    handlePatch(FOCUS_SPEC.inputPatch(value))
  }

  const handleAutoFocus = (): void => {
    handlePatch({ focus: undefined })
  }

  const selectors: ChipSelectors = {
    onScale: handleScale,
    onSmooth: handleSmooth,
    onEdge: handleEdge,
    onStrength: handleStrength,
    onFocus: handleFocus,
    onAutoFocus: handleAutoFocus,
    ...depthChipHandlers(handlePatch),
  }

  return { handleModelSelect, selectors }
}
