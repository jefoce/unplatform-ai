'use client'

import { isEmpty, isNil } from 'lodash-es'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import { DEFAULT_MODEL_ID_BY_ROLE, defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { stageVersionIdOf } from '@/features/shared/history-version-store'
import { type MattingRunRequest } from '@/features/tools/matting-action'
import { pickToolSource } from '@/features/tools/tool-sources'
import { type UpscaleRunRequest } from '@/features/tools/upscale-action'
import { useMattingRun } from '@/features/tools/use-matting-run'
import {
  type ToolModelDownload,
  useToolModelDownload,
} from '@/features/tools/use-tool-model-download'
import { useToolSources } from '@/features/tools/use-tool-sources'
import { useUpscaleRun } from '@/features/tools/use-upscale-run'
import { type HistoryItem, type ImageGridItem, isImageItem } from '@/lib/feed/output-items'

import { referenceImageItem } from '../actions/image-actions'
import { addReference } from '../actions/record-menu-actions'
import { useSelectionStore } from './selection-store'

export interface BatchToolsState {
  canReference: boolean
  canUpscale: boolean
  isUpscaling: boolean
  canRemoveBackground: boolean
  isRemovingBackground: boolean
  isRunning: boolean
  upscaleDownload: ToolModelDownload
  mattingDownload: ToolModelDownload
  onReference: () => void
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
    fromVersionId: stageVersionIdOf({ item }),
  }
}

function toMattingRequest(item: ImageGridItem, source: ToolAvailabilityEntry): MattingRunRequest {
  return { item, source, edge: 'soft', fromVersionId: stageVersionIdOf({ item }) }
}

/**
 * Batch upscale and background removal for the current image selection.
 */
export function useBatchTools(items: HistoryItem[]): BatchToolsState {
  const upscaleDownload = useToolModelDownload()
  const mattingDownload = useToolModelDownload()
  const upscale = useUpscaleRun(upscaleDownload)
  const matting = useMattingRun(mattingDownload)
  const { mattingSources, upscaleSources } = useToolSources('image')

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

  // A reference is one version, so the action stays a single pick.
  const single = items.length === 1 ? items[0] : null
  const canReference = !isNil(single)

  const handleReference = () => {
    if (isNil(single)) {
      return
    }

    if (isImageItem(single)) {
      void referenceImageItem(single)
    } else {
      void addReference(single.source)
    }

    clearSelection()
  }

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
    canReference,
    canUpscale,
    isUpscaling: upscale.isRunning,
    canRemoveBackground,
    isRemovingBackground: matting.isRunning,
    isRunning: upscale.isRunning || matting.isRunning,
    upscaleDownload,
    mattingDownload,
    onReference: handleReference,
    onUpscale: handleUpscale,
    onRemoveBackground: handleRemoveBackground,
  }
}
