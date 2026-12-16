'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown, Cpu, Download } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOptionList } from '@/features/tools/model-option-list'
import { modelOptionLabel, toolSourceKeyOrNull } from '@/features/tools/tool-sources'
import { Chip } from '@/ui/Chip'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

interface ToolModelChipProps {
  sources: ToolAvailabilityEntry[]
  selected: ToolAvailabilityEntry | null
  onSelect: (key: string) => void
  onDownload: (modelId: string) => void
}

/**
 * First bar chip: the selected tool model, with its install state.
 */
export function ToolModelChip(props: ToolModelChipProps) {
  const { sources, selected } = props
  const [isOpen, setIsOpen] = useState(false)

  let label = 'Model'

  if (!isNil(selected)) {
    label = modelOptionLabel(selected)
  }

  const badge = selected?.badge ?? null
  const isMissing = !isNil(selected) && !selected.installed

  const handleSelect = (key: string): void => {
    props.onSelect(key)
    setIsOpen(false)
  }

  const handleDownload = (modelId: string): void => {
    props.onDownload(modelId)
    setIsOpen(false)
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Chip size="bar" aria-label="Tool model" title={label}>
          {isNil(badge) && isMissing && <Download size={14} aria-hidden />}
          {isNil(badge) && !isMissing && <Cpu size={14} aria-hidden />}
          {!isNil(badge) && <EndpointBadge badge={badge} />}
          {label}
          <ChevronDown size={12} aria-hidden />
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-50 w-72">
        <ModelOptionList
          label="Tool model"
          sources={sources}
          activeKey={toolSourceKeyOrNull(selected)}
          onSelect={handleSelect}
          onDownload={handleDownload}
        />
      </PopoverContent>
    </Popover>
  )
}
