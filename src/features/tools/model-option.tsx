'use client'

import { isNil } from 'lodash-es'
import { Check } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'

import { modelOptionLabel, toolSourceKey } from './tool-sources'

function optionDetail(source: ToolAvailabilityEntry): string {
  if (source.engine === 'custom') {
    return 'Custom engine'
  }

  const state = source.installed ? 'Installed' : 'Not installed'

  if (isNil(source.sizeBytes)) {
    return state
  }

  const size = formatBytes(source.sizeBytes)

  return `${size} · ${state}`
}

interface ModelOptionProps {
  source: ToolAvailabilityEntry
  isSelected: boolean
  onSelect: (value: string) => void
  onDownload: (modelId: string) => void
}

export function ModelOption(props: ModelOptionProps) {
  const { source, isSelected } = props
  const detail = optionDetail(source)
  const rowClass = isSelected ? 'bg-hover' : 'hover:bg-hover'
  const canDownload = source.engine === 'builtin' && !source.installed

  const handleSelect = () => {
    props.onSelect(toolSourceKey(source))
  }

  const handleDownload = () => {
    props.onDownload(source.modelId)
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        data-model-option
        data-selected={isSelected}
        className={cn(
          'flex flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition',
          rowClass,
        )}
        onClick={handleSelect}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-fg">
            {modelOptionLabel(source)}
          </span>
          <span className="block truncate text-xxs text-fg-3">{detail}</span>
        </span>
        {isSelected && <Check size={14} aria-hidden />}
      </button>
      {canDownload && (
        <Button size="sm" variant="outline" data-model-download onClick={handleDownload}>
          Download
        </Button>
      )}
    </div>
  )
}
