'use client'

import { isNil } from 'lodash-es'
import type { KeyboardEvent } from 'react'

import { MattingPreview } from '@/features/preview/MattingPreview'
import { Button } from '@/ui/Button'

import { MattingOptions } from './matting-options'
import { MattingVideoNote } from './matting-video-note'
import { TOOL_PANEL_CLASSES, toolPanelClass } from './panel-layout'
import type { ToolPanelProps } from './panels/types'
import { useMattingPanel } from './panels/use-matting-panel'
import { ToolDownloadSection } from './tool-download-section'
import { ToolPanelFooter } from './tool-panel-footer'
import { handleToolPanelKey } from './tool-panel-keys'
import { useEscapeCancel } from './use-panel-keydown'

/**
 * Source, edge and result preview for one background removal.
 */
export function MattingPopover(props: ToolPanelProps) {
  const { item, versionId } = props
  const panel = useMattingPanel({ item, versionId, onClose: props.onClose })
  const { matting } = panel

  useEscapeCancel(panel.onCancel, matting.isRunning)

  const isDone = !isNil(matting.versionId)
  const cancelLabel = isDone ? 'Close' : 'Cancel'
  const optionsKey = `${panel.source?.endpointId ?? ''}|${panel.source?.modelId ?? ''}|${matting.edge}|${JSON.stringify(panel.optionValues)}`

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({ event, onClose: panel.onCancel, onPrimary: panel.onRun })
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
      className={toolPanelClass({ layout: props.layout, panel: TOOL_PANEL_CLASSES })}
      onKeyDown={handleKeyDown}
    >
      <MattingOptions
        sources={panel.sources}
        source={panel.source}
        edge={matting.edge}
        isLoading={panel.isSourcesLoading}
        extraOptions={panel.extraOptions}
        optionValues={panel.optionValues}
        onSourceChange={panel.onSourceChange}
        onEdgeChange={panel.onEdgeChange}
        onOptionChange={panel.handleOptionChange}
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

      <ToolDownloadSection title="Download Remove background model?" download={panel.download} />

      <ToolPanelFooter
        primaryLabel="Remove"
        isPrimaryDisabled={isNil(panel.source)}
        priceUsd={panel.priceUsd}
        isPrimaryHidden={isDone}
        shouldCloseOnSuccess={false}
        primaryDataAttr="data-matting-run"
        cancelLabel={cancelLabel}
        optionsKey={optionsKey}
        onCancel={panel.onCancel}
        onPrimary={panel.onRun}
        extra={refineButton}
      />
    </div>
  )
}
