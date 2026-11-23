'use client'

import { isNil } from 'lodash-es'
import { Check } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelStateLabel } from '@/features/models/model-state-label'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'

import { modelOptionLabel, toolSourceKey } from './tool-sources'

function optionDetail(source: ToolAvailabilityEntry) {
  if (source.engine === 'custom') {
    return 'Custom engine'
  }

  const state = source.installed ? 'installed' : 'absent'

  if (isNil(source.sizeBytes)) {
    return <ModelStateLabel state={state} className="text-fg-3" />
  }

  return (
    <>
      {formatBytes(source.sizeBytes)} · <ModelStateLabel state={state} className="text-fg-3" />
    </>
  )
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
  const canDownload = source.engine === 'builtin' && !source.installed

  const handleSelect = () => {
    props.onSelect(toolSourceKey(source))
  }

  const handleDownload = () => {
    props.onDownload(source.modelId)
  }

  return (
    <div
      className={cn(
        'flex items-center gap-1 rounded-lg pr-1 transition',
        isSelected && 'glass-control',
        !isSelected && 'hover:bg-hover',
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        data-model-option
        data-selected={isSelected}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left"
        onClick={handleSelect}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-fg">
            {modelOptionLabel(source)}
          </span>
          <span className="block truncate text-xxs text-fg-3">{detail}</span>
        </span>
        {isSelected && <Check size={14} aria-hidden className="shrink-0 text-accent opacity-70" />}
      </button>
      {canDownload && (
        <Button
          variant="soft"
          className="h-7 rounded-lg px-3 text-xs"
          data-model-download
          onClick={handleDownload}
        >
          Download
        </Button>
      )}
    </div>
  )
}
