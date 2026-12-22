'use client'

import { type ReactNode, useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown, Cpu, Download } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOptionList } from '@/features/tools/ModelOptionList'
import {
  modelChipLabel,
  modelOptionLabel,
  toolSourceKeyOrNull,
} from '@/features/tools/tool-sources'
import { Chip } from '@/ui/Chip'
import { EndpointBadge } from '@/ui/EndpointBadge'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { SettingIconChip } from '../options/SettingIconChip'

interface ToolModelChipProps {
  sources: ToolAvailabilityEntry[]
  selected: ToolAvailabilityEntry | null
  onSelect: (key: string) => void
  onDownload: (modelId: string) => void
  variant?: 'bar' | 'panel'
  listLabel?: string
}

/**
 * First tool chip: the selected tool model, with its install state.
 */
export function ToolModelChip(props: ToolModelChipProps) {
  const { sources, selected, variant = 'bar', listLabel = 'Tool model' } = props
  const [isOpen, setIsOpen] = useState(false)

  let label = 'Model'
  let chipLabel = label

  if (!isNil(selected)) {
    label = modelOptionLabel(selected)
    chipLabel = modelChipLabel(selected)
  }

  const badge = selected?.badge ?? null
  const isMissing = !isNil(selected) && !selected.installed
  let icon: ReactNode = <Cpu size={14} aria-hidden />

  if (!isNil(badge)) {
    icon = <EndpointBadge badge={badge} />
  } else if (isMissing) {
    icon = <Download size={14} aria-hidden />
  }

  const handleSelect = (key: string): void => {
    props.onSelect(key)
    setIsOpen(false)
  }

  const handleDownload = (modelId: string): void => {
    props.onDownload(modelId)
    setIsOpen(false)
  }

  let triggerNode: ReactNode = (
    <PopoverTrigger asChild>
      <Chip size="bar" aria-label="Tool model" title={label}>
        {icon}
        {label}
        <ChevronDown size={12} aria-hidden />
      </Chip>
    </PopoverTrigger>
  )

  if (variant === 'panel') {
    triggerNode = (
      <SettingIconChip
        ariaLabel="Tool model"
        title={label}
        tooltip={`Tool model: ${chipLabel}`}
        icon={icon}
        label={chipLabel}
      />
    )
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {triggerNode}
      <PopoverContent align="start" className="z-50 w-72">
        <ModelOptionList
          label={listLabel}
          sources={sources}
          activeKey={toolSourceKeyOrNull(selected)}
          onSelect={handleSelect}
          onDownload={handleDownload}
        />
      </PopoverContent>
    </Popover>
  )
}
