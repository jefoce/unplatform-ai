'use client'

import { type KeyboardEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import { ModelDownloadDialog } from './model-download-dialog'
import { ModelSelect } from './model-select'
import type { ToolPanelProps } from './panels/types'
import { useUpscalePanel } from './panels/use-upscale-panel'
import { ToolPanelFooter } from './tool-panel-footer'
import { pickToolSource } from './tool-sources'
import { type UpscaleRunSize, upscaleSourceSize } from './upscale-action'
import { UpscaleSummary } from './upscale-summary'
import { UpscaleTargets } from './upscale-targets'

function scaleFor(value: string): UpscaleScale | null {
  if (value === '2') {
    return 2
  }

  if (value === '4') {
    return 4
  }

  return null
}

interface ResultSizeParams {
  item: HistoryItem
  source: ToolAvailabilityEntry | null
  scale: UpscaleScale
}

interface ContentKeyParams {
  event: KeyboardEvent<HTMLDivElement>
  onClose: () => void
  onRun: () => void
}

function handleContentKey(params: ContentKeyParams): void {
  const { event, onClose, onRun } = params

  if (event.key === 'Escape') {
    event.preventDefault()
    onClose()

    return
  }

  if (event.key !== 'Enter') {
    return
  }

  if (event.target instanceof HTMLElement && !isNil(event.target.closest('[data-tool-primary]'))) {
    return
  }

  event.preventDefault()
  onRun()
}

function resultSizeFor(params: ResultSizeParams): UpscaleRunSize | null {
  const { item, source, scale } = params

  if (source?.engine !== 'builtin') {
    return null
  }

  const size = upscaleSourceSize(item)

  if (isNil(size)) {
    return null
  }

  return { width: size.width * scale, height: size.height * scale }
}

/**
 * Target scale and source picker body in the stage Tools panel.
 */
export function UpscalePanel(props: ToolPanelProps) {
  const { item, versionId } = props

  const { sources, upscale, role, defaultModelId, handleCancel } = useUpscalePanel({
    item,
    onClose: props.onClose,
  })

  const [sourceId, setSourceId] = useState<string | null>(null)
  const [scale, setScale] = useState<UpscaleScale>(2)
  const selectedSource = pickToolSource({ sources, sourceKey: sourceId, defaultModelId })
  const resultSize = resultSizeFor({ item, source: selectedSource, scale })
  const isRunning = upscale.isRunning
  const isDisabled = isNil(selectedSource) || isNil(resultSize) || isRunning

  const handleSelectScale = (value: string) => {
    const nextScale = scaleFor(value)

    if (!isNil(nextScale)) {
      setScale(nextScale)
    }
  }

  const handleRun = () => {
    if (isDisabled || isNil(selectedSource)) {
      return
    }

    void upscale.run([{ item, scale, modelId: selectedSource.modelId, fromVersionId: versionId }])
    props.onClose()
  }

  const handleDownload = (modelId: string) => {
    upscale.openDownload(modelId)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    handleContentKey({ event, onClose: props.onClose, onRun: handleRun })
  }

  return (
    <div
      role="dialog"
      aria-label="Upscale"
      data-upscale-popover
      className="w-72 space-y-2"
      onKeyDown={handleKeyDown}
    >
      <ModelSelect
        sources={sources}
        selectedKey={sourceId}
        defaultModelId={defaultModelId}
        label="Upscale model"
        emptyText="No upscaler is available."
        onSelect={setSourceId}
        onDownload={handleDownload}
      />

      {selectedSource?.engine === 'builtin' && (
        <>
          <p className="px-2 pt-1 text-xs font-medium text-fg-2">Target</p>
          <UpscaleTargets scale={scale} onSelect={handleSelectScale} />
        </>
      )}

      <UpscaleSummary
        resultSize={resultSize}
        priceUsd={null}
        isRunning={isRunning}
        progress={upscale.progress}
      />

      <ToolPanelFooter
        primaryLabel="Upscale"
        isPrimaryDisabled={isDisabled}
        isPrimaryLoading={isRunning}
        primaryDataAttr="data-upscale-run"
        onCancel={handleCancel}
        onPrimary={handleRun}
      />

      {upscale.isDialogOpen && (
        <ModelDownloadDialog
          role={role}
          modelId={upscale.dialogModelId}
          onOpenChange={upscale.onDialogOpenChange}
          onReady={upscale.onModelReady}
        />
      )}
    </div>
  )
}
