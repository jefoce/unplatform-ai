'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { ChevronDown } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOptionList } from '@/features/tools/model-option-list'
import { modelOptionLabel, toolSourceKeyOrNull } from '@/features/tools/tool-sources'
import { Popover, PopoverContent } from '@/ui/Popover'

import { SettingsTrigger } from '../options/SettingsTrigger'

interface VideoToolModelProps {
  sources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  onSelect: (key: string) => void
  onDownloadModels: (modelIds: string[]) => void
}

/**
 * Equal-width model trigger for one video tool parameter row.
 */
export function VideoToolModel(props: VideoToolModelProps) {
  let label = 'Model'

  if (!isNil(props.source)) {
    label = modelOptionLabel(props.source)
  }

  const [isOpen, setIsOpen] = useState(false)

  const handleDownload = (modelId: string): void => {
    props.onDownloadModels([modelId])
  }

  const handleSelect = (value: string): void => {
    props.onSelect(value)
    setIsOpen(false)
  }

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <SettingsTrigger ariaLabel="Tool model" title={label}>
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown size={12} aria-hidden className="ml-auto shrink-0" />
      </SettingsTrigger>
      <PopoverContent align="start" className="z-50 w-72">
        <ModelOptionList
          label="Model"
          sources={props.sources}
          activeKey={toolSourceKeyOrNull(props.source)}
          onSelect={handleSelect}
          onDownload={handleDownload}
        />
      </PopoverContent>
    </Popover>
  )
}
