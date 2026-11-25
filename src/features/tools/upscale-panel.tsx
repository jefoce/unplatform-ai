'use client'

import { type KeyboardEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'
import { Button } from '@/ui/Button'

import { ModelSelect } from './model-select'
import { ToolCancelButton } from './tool-cancel-button'
import { pickToolSource } from './tool-sources'
import { type UpscaleRunSize, upscaleSourceSize } from './upscale-action'
import { UpscaleSummary } from './upscale-summary'
import { UpscaleTargets } from './upscale-targets'

export interface UpscaleRunChoice {
  source: ToolAvailabilityEntry
  scale: UpscaleScale
}

export interface UpscalePanelProps {
  item: HistoryItem
  sources: ToolAvailabilityEntry[]
  isRunning: boolean
  progress: number | null
  onCancel: () => void
  onClose: () => void
  onRun: (choice: UpscaleRunChoice) => void
  onDownload: (modelId: string) => void
  priceUsd?: number | null
}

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

  if (event.target instanceof HTMLElement && !isNil(event.target.closest('[data-upscale-run]'))) {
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
export function UpscalePanel(props: UpscalePanelProps) {
  const { item, sources, isRunning, progress } = props
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [scale, setScale] = useState<UpscaleScale>(2)
  const isVideo = isVideoItem(item)
  const role = isVideo ? 'upscale_video' : 'upscale'
  const defaultModelId = defaultModelIdForToolRole(role)
  const selectedSource = pickToolSource({ sources, sourceKey: sourceId, defaultModelId })
  const resultSize = resultSizeFor({ item, source: selectedSource, scale })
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

    props.onRun({ source: selectedSource, scale })
    props.onClose()
  }

  const handleCancel = () => {
    if (isRunning) {
      props.onCancel()
    }

    props.onClose()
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
        onDownload={props.onDownload}
      />

      {selectedSource?.engine === 'builtin' && (
        <>
          <p className="px-2 pt-1 text-xs font-medium text-fg-2">Target</p>
          <UpscaleTargets scale={scale} onSelect={handleSelectScale} />
        </>
      )}

      <UpscaleSummary
        resultSize={resultSize}
        priceUsd={props.priceUsd ?? null}
        isRunning={isRunning}
        progress={progress}
      />

      <div className="flex justify-end gap-2 pt-1">
        <ToolCancelButton key="tool-cancel" label="Cancel" onCancel={handleCancel} />
        <Button
          size="footer"
          variant="primary"
          data-upscale-run
          className="min-w-20"
          disabled={isDisabled}
          loading={isRunning}
          onClick={handleRun}
        >
          Upscale
        </Button>
      </div>
    </div>
  )
}
