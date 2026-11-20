'use client'

import { isNil } from 'lodash-es'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Button } from '@/ui/Button'

import { openMaskEditor } from './mask/mask-editor-store'
import { MattingOptions } from './matting-options'
import { MattingPreview } from './matting-preview'

interface MattingPopoverProps {
  item: ImageGridItem
  sources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  edge: ToolEdgeMode
  isRunning: boolean
  progress: number | null
  versionId: string | null
  stamp: number
  onSourceChange: (source: ToolAvailabilityEntry) => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onRun: () => void
  onClose: () => void
}

/**
 * Source, edge and result preview for one background removal.
 */
export function MattingPopover(props: MattingPopoverProps) {
  const { item, edge, isRunning, progress, versionId, stamp } = props
  const isDone = !isNil(versionId)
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

  return (
    <div
      role="dialog"
      aria-label="Remove background"
      data-matting-popover
      className="w-72 space-y-2"
    >
      <MattingOptions
        sources={props.sources}
        source={props.source}
        edge={edge}
        onSourceChange={props.onSourceChange}
        onEdgeChange={props.onEdgeChange}
      />

      {!isNil(versionId) && (
        <MattingPreview recordId={item.recordId} versionId={versionId} stamp={stamp} />
      )}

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
            disabled={isNil(props.source) || isRunning}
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
