'use client'

import type { ToolKind } from '@/core/tools/tool-kind'
import { defaultOptionValues, extraToolOptions } from '@/core/tools/tool-option-resolve'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'

import { ToolExtraOptionChip } from './ToolExtraOptionChip'

interface ToolExtraOptionChipsProps {
  kind: ToolKind
  source: ToolAvailabilityEntry | null
}

/**
 * Bar chips for protocol options the selected custom engine declares.
 */
export function ToolExtraOptionChips(props: ToolExtraOptionChipsProps) {
  const { kind, source } = props

  const optionValuesBySource = useToolModeStore((state) => {
    return state.optionValuesBySource
  })

  const setOptionValue = useToolModeStore((state) => {
    return state.setOptionValue
  })

  const sourceKey = toolEngineKey(source)
  const extras = extraToolOptions(kind, source)

  const values = {
    ...defaultOptionValues(extras),
    ...(optionValuesBySource[sourceKey] ?? {}),
  }

  const handleOptionChange = (name: string, value: ToolOptionValue): void => {
    setOptionValue({ sourceKey, name, value })
  }

  return (
    <>
      {extras.map((option) => {
        return (
          <ToolExtraOptionChip
            key={option.name}
            option={option}
            value={values[option.name] ?? null}
            onChange={handleOptionChange}
          />
        )
      })}
    </>
  )
}
