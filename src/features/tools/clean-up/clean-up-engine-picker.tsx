'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown, Sparkles } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOptionList } from '@/features/tools/model-option-list'
import {
  modelOptionLabelOrNone,
  pickToolSource,
  sortToolSources,
  toolSourceKeyOrNull,
} from '@/features/tools/tool-sources'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

interface CleanUpEnginePickerProps {
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  isDisabled: boolean
  onSelect: (value: string) => void
  onDownload: (modelId: string) => void
}

/**
 * Footer engine picker, built-in tiers then custom engines.
 */
export function CleanUpEnginePicker(props: CleanUpEnginePickerProps) {
  const { sources, selectedKey, isDisabled } = props
  const [isOpen, setIsOpen] = useState(false)

  const sorted = sortToolSources(sources)

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: 'migan-512',
  })

  const activeKey = toolSourceKeyOrNull(selected)

  const handleSelect = (value: string) => {
    props.onSelect(value)
    setIsOpen(false)
  }

  const handleDownload = (modelId: string) => {
    const source = sources.find((entry) => {
      return entry.modelId === modelId
    })

    if (!isNil(source)) {
      props.onSelect(toolSourceKeyOrNull(source) ?? '')
    }

    props.onDownload(modelId)
    setIsOpen(false)
  }

  return (
    <div data-clean-up-engine className="flex min-w-0 items-center gap-2">
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Chip
            size="md"
            aria-label="Clean up engine"
            data-clean-up-engine-chip
            disabled={isDisabled}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">
              <Sparkles size={14} aria-hidden />
            </span>
            {modelOptionLabelOrNone(selected)}
            <ChevronDown size={12} aria-hidden />
          </Chip>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72">
          <ModelOptionList
            label="Clean up engine"
            sources={sorted}
            activeKey={activeKey}
            onSelect={handleSelect}
            onDownload={handleDownload}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
