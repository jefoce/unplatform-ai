'use client'

import { isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { type HistoryItem, isImageItem } from '@/lib/feed/output-items'
import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'

import { openMaskEditor } from './mask/mask-editor-store'
import { MattingOptions } from './matting-options'
import { MattingPreview } from './matting-preview'
import { MattingVideoNote } from './matting-video-note'
import { ToolCancelButton } from './tool-cancel-button'

interface MattingPopoverProps {
  kind: RecordKind
  item: HistoryItem
  sources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  edge: ToolEdgeMode
  isRunning: boolean
  progress: number | null
  versionId: string | null
  stamp: number
  onSourceChange: (source: ToolAvailabilityEntry) => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onDownload: (modelId: string) => void
  onRun: () => void
  onCancel: () => void
  onClose: () => void
}

/**
 * Source, edge and result preview for one background removal.
 */
export function MattingPopover(props: MattingPopoverProps) {
  const { item, kind, edge, isRunning, progress, versionId, stamp } = props
  const isDone = !isNil(versionId)
  const canRefine = isDone && kind === 'image'
  let closeLabel = 'Cancel'
  let progressLabel = 'Working…'

  if (isDone) {
    closeLabel = 'Close'
  }

  if (!isNil(progress)) {
    progressLabel = `Working ${String(progress)}%`
  }

  const handleRefine = () => {
    if (!canRefine || isNil(versionId) || !isImageItem(item)) {
      return
    }

    openMaskEditor(item, versionId)
    props.onClose()
  }

  const handleCancel = () => {
    if (isRunning) {
      props.onCancel()
    }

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
        onDownload={props.onDownload}
      />

      <MattingVideoNote kind={kind} />

      {!isNil(versionId) && (
        <MattingPreview kind={kind} recordId={item.recordId} versionId={versionId} stamp={stamp} />
      )}

      <div className="min-h-8">
        {isRunning && (
          <>
            <p key="matting-progress" className="w-24 text-xxs text-fg-2 tabular-nums">
              {progressLabel}
            </p>
            <ProgressBar value={(progress ?? 0) / 100} label="Background removal progress" />
          </>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <ToolCancelButton key="tool-cancel" label={closeLabel} onCancel={handleCancel} />
        {canRefine && (
          <Button size="footer" variant="soft" onClick={handleRefine}>
            Refine
          </Button>
        )}
        {!isDone && (
          <Button
            size="footer"
            variant="primary"
            data-matting-run
            className="min-w-20"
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
