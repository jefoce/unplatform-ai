'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { Chip, type ChipSize } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Spinner } from '@/ui/Spinner'

import { ModelOptionList } from './model-option-list'
import {
  modelOptionLabelOrNone,
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from './tool-sources'

interface ModelSelectProps {
  label: string
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  defaultModelId: string | null
  emptyText: string
  isLoading?: boolean
  size?: ChipSize
  onSelect: (value: string) => void
  onDownload: (modelId: string) => void
}

function memoryNote(source: ToolAvailabilityEntry | null): string | null {
  if (isNil(source) || isNil(source.minFreeMemoryMb)) {
    return null
  }

  if (source.minFreeMemoryMb < 4096) {
    return null
  }

  return `needs ~${String(Math.round(source.minFreeMemoryMb / 1024))} GB`
}

/**
 * Tier picker shared by the stage tools and the mask editor.
 */
export function ModelSelect(props: ModelSelectProps) {
  const { sources, selectedKey } = props
  const [isOpen, setIsOpen] = useState(false)

  if (sources.length === 0 && props.isLoading === true) {
    return (
      <div data-model-select className="space-y-1">
        <div className="flex items-center justify-between gap-2 px-2">
          <span className="text-xs font-medium text-fg-2">Model</span>
          <Chip size={props.size ?? 'sm'} aria-label={props.label} disabled>
            <Spinner size={12} />
            Loading models
          </Chip>
        </div>
      </div>
    )
  }

  if (sources.length === 0) {
    return <p className="px-2 pb-1 text-xxs text-fg-3">{props.emptyText}</p>
  }

  const sorted = sortToolSources(sources)

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: props.defaultModelId,
  })

  const activeKey = toolSourceKeyOrNull(selected)
  const selectedLabel = modelOptionLabelOrNone(selected)

  const note = memoryNote(selected)

  const handleSelect = (value: string) => {
    props.onSelect(value)
    setIsOpen(false)
  }

  const handleDownload = (modelId: string) => {
    const source = sources.find((entry) => {
      return entry.modelId === modelId
    })

    if (!isNil(source)) {
      props.onSelect(toolSourceKey(source))
    }

    props.onDownload(modelId)
    setIsOpen(false)
  }

  return (
    <div data-model-select className="space-y-1">
      <div className="flex items-center justify-between gap-2 px-2">
        <span className="text-xs font-medium text-fg-2">Model</span>
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Chip size={props.size ?? 'sm'} aria-label={props.label}>
              {selectedLabel}
              <ChevronDown size={12} aria-hidden />
            </Chip>
          </PopoverTrigger>
          <PopoverContent align="end" className="z-60 w-72">
            <ModelOptionList
              label={props.label}
              sources={sorted}
              activeKey={activeKey}
              onSelect={handleSelect}
              onDownload={handleDownload}
            />
          </PopoverContent>
        </Popover>
      </div>
      {!isNil(note) && (
        <p data-model-floor className="px-2 text-xxs text-fg-3">
          {note}
        </p>
      )}
    </div>
  )
}
