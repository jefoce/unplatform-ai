'use client'

import { useEffect } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import { DEFAULT_MODEL_ID_BY_ROLE, defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type MattingRunRequest } from '@/features/tools/matting-action'
import { pickToolSource } from '@/features/tools/tool-sources'
import { type UpscaleRunRequest } from '@/features/tools/upscale-action'
import { useMattingRun } from '@/features/tools/use-matting-run'
import { useToolSources } from '@/features/tools/use-tool-sources'
import { useUpscaleRun } from '@/features/tools/use-upscale-run'
import { type HistoryItem, type ImageGridItem, isImageItem } from '@/lib/feed/output-items'

import { useSelectionStore } from './selection-store'

interface BatchToolDialog {
  isOpen: boolean
  modelId: string | null
  onOpenChange: (isOpen: boolean) => void
  onReady: () => void
}

export interface BatchToolsState {
  canUpscale: boolean
  isUpscaling: boolean
  canRemoveBackground: boolean
  isRemovingBackground: boolean
  isRunning: boolean
  upscaleDialog: BatchToolDialog
  mattingDialog: BatchToolDialog
  onUpscale: () => void
  onRemoveBackground: () => void
}

function upscaleTargets(items: HistoryItem[]): ImageGridItem[] {
  if (isEmpty(items) || items.length > HISTORY_BATCH_MAX) {
    return []
  }

  const images = items.filter(isImageItem)

  if (images.length !== items.length) {
    return []
  }

  return images
}

function toUpscaleRequest(item: ImageGridItem, source: ToolAvailabilityEntry): UpscaleRunRequest {
  return {
    item,
    scale: 4,
    modelId: source.modelId,
    source,
    fromVersionId: item.source.edits?.coverId ?? null,
  }
}

function toMattingRequest(item: ImageGridItem, source: ToolAvailabilityEntry): MattingRunRequest {
  return { item, source, edge: 'soft', fromVersionId: item.source.edits?.coverId ?? null }
}

/**
 * Batch upscale and background removal for the current image selection.
 */
export function useBatchTools(items: HistoryItem[]): BatchToolsState {
  const upscale = useUpscaleRun()
  const matting = useMattingRun()
  const { mattingSources, upscaleSources } = useToolSources('image')

  // The selection bar owns a card request only until its first mount.
  useEffect(() => {
    useHistoryVersionStore.getState().takeToolsRun()
  }, [])

  const upscaleSource = pickToolSource({
    sources: upscaleSources,
    sourceKey: null,
    defaultModelId: DEFAULT_MODEL_ID_BY_ROLE.upscale,
  })

  const mattingSource = pickToolSource({
    sources: mattingSources,
    sourceKey: null,
    defaultModelId: defaultModelIdForToolRole('remove_background'),
  })

  const clearSelection = useSelectionStore((state) => {
    return state.clear
  })

  const targets = upscaleTargets(items)
  const canUpscale = targets.length > 0 && !isNil(upscaleSource)
  const canRemoveBackground = canUpscale && !isNil(mattingSource)

  const handleUpscale = () => {
    if (targets.length === 0 || isNil(upscaleSource)) {
      return
    }

    void upscale.run(
      targets.map((item) => {
        return toUpscaleRequest(item, upscaleSource)
      }),
    )

    clearSelection()
  }

  const handleRemoveBackground = () => {
    if (targets.length === 0 || isNil(mattingSource)) {
      return
    }

    void matting.run(
      targets.map((item) => {
        return toMattingRequest(item, mattingSource)
      }),
    )

    clearSelection()
  }

  return {
    canUpscale,
    isUpscaling: upscale.isRunning,
    canRemoveBackground,
    isRemovingBackground: matting.isRunning,
    isRunning: upscale.isRunning || matting.isRunning,
    upscaleDialog: {
      isOpen: upscale.isDialogOpen,
      modelId: upscale.dialogModelId,
      onOpenChange: upscale.onDialogOpenChange,
      onReady: upscale.onModelReady,
    },
    mattingDialog: {
      isOpen: matting.isDialogOpen,
      modelId: matting.dialogModelId,
      onOpenChange: matting.onDialogOpenChange,
      onReady: matting.onModelReady,
    },
    onUpscale: handleUpscale,
    onRemoveBackground: handleRemoveBackground,
  }
}
