'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { openMaskEditor } from '../mask/mask-editor-store'
import { pickToolSource } from '../tool-sources'
import { useMattingRun } from '../use-matting-run'
import { useToolRunGate } from '../use-tool-run-gate'
import { useToolSources } from '../use-tool-sources'

interface UseMattingPanelParams {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
}

/**
 * Source, edge, run and result state for one background removal panel.
 */
export function useMattingPanel(params: UseMattingPanelParams) {
  const { item, versionId, onClose } = params
  const { mattingSources } = useToolSources(item.recordKind)
  const matting = useMattingRun()
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'remove_background_video' : 'remove_background'

  const firstSource = pickToolSource({
    sources: mattingSources,
    sourceKey: null,
    defaultModelId: defaultModelIdForToolRole(role),
  })

  const [selectedSource, setSelectedSource] = useState<ToolAvailabilityEntry | null>(firstSource)
  const source = selectedSource ?? firstSource
  let progressLabel = 'Working…'

  if (!isNil(matting.progress)) {
    progressLabel = `Working ${String(matting.progress)}%`
  }

  const canRefine = !isVideo && !isNil(matting.versionId)

  let modelIds: string[] = []

  if (source?.engine === 'builtin') {
    modelIds = [source.modelId]
  }

  const gate = useToolRunGate(modelIds, () => {
    if (isNil(source)) {
      return
    }

    void matting.run([{ item, source, edge: matting.edge, fromVersionId: versionId }])
  })

  const handleEdgeChange = (edge: ToolEdgeMode) => {
    if (!isNil(matting.versionId)) {
      void matting.applyEdge({ recordId: item.recordId, versionId: matting.versionId, edge })

      return
    }

    matting.setEdge(edge)
  }

  const handleRefine = () => {
    if (!canRefine || isNil(matting.versionId)) {
      return
    }

    openMaskEditor(item, matting.versionId)
    onClose()
  }

  const handleCancel = () => {
    if (matting.isRunning) {
      void matting.cancel()
    }

    onClose()
  }

  return {
    matting,
    download: gate.download,
    role,
    sources: mattingSources,
    source,
    canRefine,
    progressLabel,
    onSourceChange: setSelectedSource,
    onRun: gate.handleRun,
    onEdgeChange: handleEdgeChange,
    onRefine: handleRefine,
    onCancel: handleCancel,
    onDownload: gate.handleDownload,
  }
}
