'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { type NumberOptionRange, numberOptionRange, toolOptionOf } from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

const STRENGTH_FALLBACK = { min: 0, max: 100, step: 1, value: 40 }

interface StrengthState {
  sourceKey: string
  value: number
}

interface UseBlurSettingsParams {
  customSource: ToolAvailabilityEntry | null
  sourceKey: string
}

function strengthRangeOf(option: UpaiToolOption | null): NumberOptionRange {
  if (isNil(option)) {
    return STRENGTH_FALLBACK
  }

  return numberOptionRange(option, STRENGTH_FALLBACK)
}

/**
 * Strength slider and its per-source range. Resets when the source changes.
 */
export function useBlurSettings(params: UseBlurSettingsParams) {
  const { customSource, sourceKey } = params
  const range = strengthRangeOf(toolOptionOf(customSource, 'strength'))
  const optionValues = useToolOptionValues(customSource, ['strength'])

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
