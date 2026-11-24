'use client'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { TOOLS_UPSCALE, type ToolsMode } from './tools-pill-panel'
import type { UpscaleRunChoice } from './upscale-panel'
import type { MattingRunController } from './use-matting-run'
import type { UpscaleRunController } from './use-upscale-run'

export interface ToolHandlersParams {
  item: HistoryItem
  targetVersionId: string | null
  mode: ToolsMode
  upscale: UpscaleRunController
  matting: MattingRunController
  selectedSource: ToolAvailabilityEntry | null
}

/**
 * Run handlers shared by the upscale and matting panels.
 */
export function useToolHandlers(params: ToolHandlersParams) {
  const { item, targetVersionId, mode, upscale, matting, selectedSource } = params

  const handleUpscaleRun = (choice: UpscaleRunChoice) => {
    void upscale.run([
      {
        item,
        scale: choice.scale,
        modelId: choice.source.modelId,
        fromVersionId: targetVersionId,
      },
    ])
  }

  const handleMattingRun = () => {
    if (isNil(selectedSource)) {
      return
    }

    void matting.run([
      { item, source: selectedSource, edge: matting.edge, fromVersionId: targetVersionId },
    ])
  }

  const handleDownloadModel = (modelId: string) => {
    if (mode === TOOLS_UPSCALE) {
      upscale.openDownload(modelId)

      return
    }

    matting.openDownload(modelId)
  }

  const handleEdgeChange = (edge: ToolEdgeMode) => {
    if (!isNil(matting.versionId)) {
      void matting.applyEdge({ recordId: item.recordId, versionId: matting.versionId, edge })

      return
    }

    matting.setEdge(edge)
  }

  return { handleUpscaleRun, handleMattingRun, handleDownloadModel, handleEdgeChange }
}

export function sizeOf(item: HistoryItem): PixelSize | null {
  if (isNil(item.width) || isNil(item.height)) {
    return null
  }

  return { width: item.width, height: item.height }
}

export function durationOf(item: HistoryItem): number | null {
  if (!isVideoItem(item)) {
    return null
  }

  return item.source.output?.durationSec ?? null
}
