'use client'

import { useState } from 'react'

import { STRENGTH_SPEC } from '@/core/tools/tool-option-number-specs'
import { numberRangeOf } from '@/core/tools/tool-option-resolve'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { type NumberOptionRange } from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

interface StrengthState {
  sourceKey: string
  value: number
}

interface UseBlurSettingsParams {
  customSource: ToolAvailabilityEntry | null
  sourceKey: string
}

function strengthRangeOf(source: ToolAvailabilityEntry | null): NumberOptionRange {
  const range = numberRangeOf(STRENGTH_SPEC, source)
  const floor = STRENGTH_SPEC.defaultValue ?? STRENGTH_SPEC.min

  return {
    min: range.min,
    max: range.max,
    step: range.step,
    value: range.defaultValue ?? floor,
  }
}

/**
 * Strength slider and its per-source range. Resets when the source changes.
 */
export function useBlurSettings(params: UseBlurSettingsParams) {
  const { customSource, sourceKey } = params
  const range = strengthRangeOf(customSource)
  const optionValues = useToolOptionValues('blur_background', customSource)

  const [strengthState, setStrengthState] = useState<StrengthState>({
    sourceKey,
    value: range.value,
  })

  if (strengthState.sourceKey !== sourceKey) {
    setStrengthState({ sourceKey, value: range.value })
  }

  const setStrength = (value: number) => {
    setStrengthState({ sourceKey, value })
  }

  return {
    strength: strengthState.value,
    setStrength,
    range,
    optionValues,
  }
}
