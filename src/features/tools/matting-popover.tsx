'use client'

import { isNil } from 'lodash-es'
import type { KeyboardEvent } from 'react'

import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'

import { MattingOptions } from './matting-options'
import { MattingPreview } from './matting-preview'
import { MattingVideoNote } from './matting-video-note'
import { ModelDownloadDialog } from './model-download-dialog'
import type { ToolPanelProps } from './panels/types'
import { useMattingPanel } from './panels/use-matting-panel'
import { ToolDownloadSection } from './tool-download-section'
import { ToolPanelFooter } from './tool-panel-footer'
import { handleToolPanelKey } from './tool-panel-keys'

/**
 * Source, edge and result preview for one background removal.
 */
export function MattingPopover(props: ToolPanelProps) {
  const { item, versionId } = props
  const panel = useMattingPanel({ item, versionId, onClose: props.onClose })
  const { matting } = panel
  const isDone = !isNil(matting.versionId)
  const cancelLabel = isDone ? 'Close' : 'Cancel'

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose: props.onClose, onPrimary: panel.onRun })
  }

  const refineButton = panel.canRefine && (
    <Button size="footer" variant="soft" onClick={panel.onRefine}>
      Refine
    </Button>
  )

  return (
    <div
      role="dialog"
      aria-label="Remove background"
      data-matting-popover
      className="w-72 space-y-2"
      onKeyDown={handleKeyDown}
    >
      <MattingOptions
        sources={panel.sources}
        source={panel.source}
        edge={matting.edge}
        onSourceChange={panel.onSourceChange}
        onEdgeChange={panel.onEdgeChange}
        onDownload={panel.onDownload}
      />

      <MattingVideoNote kind={item.recordKind} />

      {!isNil(matting.versionId) && (
        <MattingPreview
          kind={item.recordKind}
          recordId={item.recordId}
          versionId={matting.versionId}
          stamp={matting.stamp}
        />
      )}

      <div className="min-h-8">
        {matting.isRunning && (
          <>
            <p key="matting-progress" className="w-24 text-xxs text-fg-2 tabular-nums">
              {panel.progressLabel}
            </p>
            <ProgressBar
              value={(matting.progress ?? 0) / 100}
              label="Background removal progress"
            />
          </>
        )}
      </div>

      <ToolPanelFooter
        primaryLabel="Remove"
        isPrimaryDisabled={isNil(panel.source) || matting.isRunning}
        isPrimaryLoading={matting.isRunning}
        isPrimaryHidden={isDone}
        primaryDataAttr="data-matting-run"
        cancelLabel={cancelLabel}
        onCancel={panel.onCancel}
        onPrimary={panel.onRun}
        extra={refineButton}
      />

      {matting.isDialogOpen && (
        <ModelDownloadDialog
          role={panel.role}
          modelId={matting.dialogModelId}
          onOpenChange={matting.onDialogOpenChange}
          onReady={matting.onModelReady}
        />
      )}

      <ToolDownloadSection title="Download Remove background model?" download={panel.download} />
    </div>
  )
}
