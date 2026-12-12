'use client'

import { useState } from 'react'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { toolSourceKeyOrNull } from '../tool-sources'
import { defaultOptionValues, extraToolOptions, type ToolOptionValue } from './tool-options'

type ToolOptionValueMap = Record<string, ToolOptionValue>

type ValuesBySource = Record<string, ToolOptionValueMap>

export interface ToolOptionValues {
  options: UpaiToolOption[]
  values: ToolOptionValueMap
  sourceKey: string
  onChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Editable values for the options a custom engine adds.
 */
export function useToolOptionValues(
  source: ToolAvailabilityEntry | null,
  known: string[],
): ToolOptionValues {
  const [valuesBySource, setValuesBySource] = useState<ValuesBySource>({})

  const sourceKey = toolSourceKeyOrNull(source) ?? 'builtin'
  const options = extraToolOptions(source, known)
  const defaults = defaultOptionValues(options)
  const values = valuesBySource[sourceKey] ?? defaults

  const onChange = (name: string, value: ToolOptionValue) => {
    setValuesBySource((current) => {
      const existing = current[sourceKey] ?? defaults

      return { ...current, [sourceKey]: { ...existing, [name]: value } }
    })
  }

  return { options, values, sourceKey, onChange }
}
