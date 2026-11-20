'use client'

import { isNil } from 'lodash-es'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Button } from '@/ui/Button'
import { CheckItem } from '@/ui/CheckItem'

import { openMaskEditor } from './mask/mask-editor-store'
import { MattingPreview } from './matting-preview'

const EDGE_OPTIONS = [
  { value: 'soft', label: 'Soft edge', detail: 'Feathered alpha from the mask' },
  { value: 'hard', label: 'Hard edge', detail: 'Binary alpha cut at the midpoint' },
] as const

interface MattingPopoverProps {
  item: ImageGridItem
  source: ToolAvailabilityEntry | null
  edge: ToolEdgeMode
  isRunning: boolean
  progress: number | null
  versionId: string | null
  stamp: number
  onEdgeChange: (edge: ToolEdgeMode) => void
  onRun: () => void
  onClose: () => void
}

function edgeOf(value: string): ToolEdgeMode | null {
  if (value === 'soft') {
    return 'soft'
  }

  if (value === 'hard') {
    return 'hard'
  }

  return null
}

/**
 * Edge picker and result preview for one background removal.
 */
export function MattingPopover(props: MattingPopoverProps) {
  const { item, source, edge, isRunning, progress, versionId, stamp } = props
  const isDone = !isNil(versionId)
  const sourceTitle = source?.title ?? 'No engine available'
  let closeLabel = 'Cancel'
  let progressLabel = 'Working…'

  if (isDone) {
    closeLabel = 'Close'
  }

  if (!isNil(progress)) {
    progressLabel = `Working ${String(progress)}%`
  }

  const handleRefine = () => {
    if (isNil(versionId)) {
      return
    }

    openMaskEditor(item, versionId)
    props.onClose()
  }

  const handleSelectEdge = (value: string) => {
    const nextEdge = edgeOf(value)

    if (!isNil(nextEdge)) {
      props.onEdgeChange(nextEdge)
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Remove background"
      data-matting-popover
      className="w-72 space-y-2"
    >
      <div className="px-2 pt-1">
        <p className="text-xs font-medium text-fg">Remove background</p>
        <p className="truncate text-xxs text-fg-3">{sourceTitle}</p>
      </div>

      {!isNil(versionId) && (
        <MattingPreview recordId={item.recordId} versionId={versionId} stamp={stamp} />
      )}

      <div role="radiogroup" aria-label="Edge" className="space-y-1">
        {EDGE_OPTIONS.map((option) => {
          return (
            <CheckItem
              key={option.value}
              value={option.value}
              label={option.label}
              detail={option.detail}
              isChecked={option.value === edge}
              onSelect={handleSelectEdge}
            />
          )
        })}
      </div>

      {isRunning && <p className="px-2 text-xxs text-fg-2">{progressLabel}</p>}

      <div className="flex justify-end gap-2 pt-1">
        <Button size="sm" variant="ghost" onClick={props.onClose}>
          {closeLabel}
        </Button>
        {isDone && (
          <Button size="sm" variant="secondary" onClick={handleRefine}>
            Refine
          </Button>
        )}
        {!isDone && (
          <Button
            size="sm"
            variant="primary"
            data-matting-run
            disabled={isNil(source) || isRunning}
            loading={isRunning}
            onClick={props.onRun}
          >
            Remove
          </Button>
        )}
      </div>
    </div>
  )
}
