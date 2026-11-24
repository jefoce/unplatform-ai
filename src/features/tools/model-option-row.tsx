'use client'

import { isNil } from 'lodash-es'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'

interface ModelOptionRowProps {
  title: string
  description: string | null
  detail: ReactNode
  isSelected: boolean
  isDisabled: boolean
  isDownloadable: boolean
  onSelect: () => void
  onDownload: (() => void) | null
}

function rowClasses(isSelected: boolean, isDisabled: boolean): string {
  if (isSelected && !isDisabled) {
    return 'glass-control'
  }

  if (!isSelected && !isDisabled) {
    return 'hover:bg-hover'
  }

  return ''
}

/**
 * One full-width model row with an optional download control.
 */
export function ModelOptionRow(props: ModelOptionRowProps) {
  const { title, description, detail, isSelected, isDisabled, isDownloadable } = props
  const isActive = isSelected && !isDisabled

  return (
    <div
      className={cn(
        'flex items-center gap-1 rounded-lg pr-1 transition',
        rowClasses(isSelected, isDisabled),
        isDisabled && 'opacity-60',
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        data-model-option
        data-selected={isSelected}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left"
        disabled={isDisabled}
        onClick={props.onSelect}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-fg">{title}</span>
          {!isNil(description) && (
            <span className="block truncate text-xxs text-fg-3">{description}</span>
          )}
          <span className="block truncate text-xxs text-fg-3">{detail}</span>
        </span>
        {isActive && <Check size={14} aria-hidden className="shrink-0 text-accent opacity-70" />}
      </button>
      {isDownloadable && !isNil(props.onDownload) && (
        <Button
          variant="soft"
          className="h-7 rounded-lg px-3 text-xs"
          data-model-download
          onClick={props.onDownload}
        >
          Download
        </Button>
      )}
    </div>
  )
}
