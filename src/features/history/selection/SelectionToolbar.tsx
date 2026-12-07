'use client'

import { Trash2, X } from 'lucide-react'

import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolKind } from '@/core/tools/tool-kind'
import { cn } from '@/lib/cn'
import type { HistoryItem, ImageGridItem } from '@/lib/feed/output-items'
import { Tooltip } from '@/ui/Tooltip'

import { ACTION_BUTTON_CLASSES } from './selection-action-classes'
import { SelectionStack } from './SelectionStack'
import { SelectionToolbarActions } from './SelectionToolbarActions'

const NOUN = {
  image: 'images',
  video: 'videos',
} satisfies Record<RecordKind, string>

interface SelectionToolbarProps {
  isActive: boolean
  count: number
  kind: RecordKind
  stack: string[]
  byId: Map<string, HistoryItem>
  completedCount: number
  isBusy: boolean
  canReference: boolean
  referenceReason: string | null
  canUpscale: boolean
  upscaleItems: ImageGridItem[]
  toolAvailability: ToolAvailability
  onTool: (tool: ToolKind) => void
  onReference: () => void
  onDownload: () => void
  onDelete: () => void
  onClear: () => void
}

/**
 * Floating batch actions for the current selection.
 */
export function SelectionToolbar(props: SelectionToolbarProps) {
  const { isActive, count, kind, stack, byId, isBusy } = props
  const noun = NOUN[kind]

  const actions = {
    onReference: props.onReference,
    onDownload: props.onDownload,
    onClear: props.onClear,
  }

  return (
    <div
      role="toolbar"
      aria-label={`Selected ${noun}`}
      data-glass-refract
      inert={!isActive}
      className={cn(
        'absolute bottom-6 left-1/2 z-40 flex h-14 max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-card border border-line-strong glass p-2 shadow-selection transition duration-150 ease-out linux:bg-surface-2',
        isActive && 'translate-y-0 opacity-100',
        !isActive && 'translate-y-2 opacity-0',
        !isActive && 'pointer-events-none',
      )}
    >
      <SelectionStack stack={stack} byId={byId} />

      <span
        aria-live="polite"
        className="w-24 shrink-0 text-sm font-medium whitespace-nowrap text-fg tabular-nums"
      >
        {count} selected
      </span>

      <SelectionToolbarActions
        count={count}
        noun={noun}
        isVideo={kind === 'video'}
        completedCount={props.completedCount}
        isBusy={isBusy}
        canReference={props.canReference}
        referenceReason={props.referenceReason}
        canUpscale={props.canUpscale}
        upscaleItems={props.upscaleItems}
        toolAvailability={props.toolAvailability}
        onTool={props.onTool}
        actions={actions}
      />

      <Tooltip content={`Delete selected ${noun}`}>
        <span className="inline-flex">
          <button
            type="button"
            className={cn(ACTION_BUTTON_CLASSES, 'w-10')}
            disabled={isBusy}
            onClick={props.onDelete}
            aria-label={`Delete selected ${noun}`}
          >
            <Trash2 size={15} aria-hidden />
          </button>
        </span>
      </Tooltip>

      <Tooltip content="Clear selection">
        <span className="inline-flex">
          <button
            type="button"
            aria-label="Clear selection"
            onClick={props.onClear}
            className={cn(ACTION_BUTTON_CLASSES, 'w-10')}
          >
            <X size={16} aria-hidden />
          </button>
        </span>
      </Tooltip>
    </div>
  )
}
