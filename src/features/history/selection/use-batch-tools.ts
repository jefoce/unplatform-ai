'use client'

import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import type { MediaKind } from '@/core/media/media-types'
import { builtinModelName } from '@/core/models/model-names'
import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import { addReferenceToActiveBar } from '@/features/image-generator/add-reference-to-active-bar'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { useWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { useToolRunKindState } from '@/features/tools/tool-run-status'
import { pickToolSource } from '@/features/tools/tool-sources'
import { upscaleSourceSize } from '@/features/tools/upscale-action'
import { useToolSources } from '@/features/tools/use-tool-sources'
import { type HistoryItem, type ImageGridItem, isImageItem } from '@/lib/feed/history-item'
import { useAsyncAction } from '@/lib/use-async-action'

import { addReferenceBatch, referenceBatchText } from './reference-plan'
import { useSelectionStore } from './selection-store'
import { useReferenceCap } from './use-reference-cap'
import { useSelectedEditVersions } from './use-selected-edit-versions'

const TOOL_REFERENCE_REASON = 'Clear the tool input to add references'

export interface BatchToolsState {
  canReference: boolean
  referenceReason: string | null
  canUpscale: boolean
  upscaleReason: string | null
  upscaleItems: ImageGridItem[]
  isRunning: boolean
  close: () => void
  onReference: () => void
}

interface UpscaleBlockParams {
  count: number
  upscaleCount: number
  hasSource: boolean
  isAllImages: boolean
}

/**
 * Why the upscale action is disabled, naming the model when it is missing.
 */
export function upscaleBlockReason(params: UpscaleBlockParams): string | null {
  const { count, upscaleCount, hasSource, isAllImages } = params

  if (count > HISTORY_BATCH_MAX) {
    return `Select up to ${HISTORY_BATCH_MAX} images`
  }

  if (!isAllImages) {
    return 'Select only images to upscale'
  }

  if (!hasSource) {
    return `The ${builtinModelName(DEFAULT_MODEL_ID_BY_ROLE.upscale)} model is not available`
  }

  if (upscaleCount === 0) {
    return 'Select finished images to upscale'
  }

  return null
}

function selectionKind(items: HistoryItem[]): MediaKind | null {
  if (isEmpty(items)) {
    return null
  }

  const first = items[0]

  if (isNil(first)) {
    return null
  }

  const kind = first.recordKind

  const isSameKind = items.every((item) => {
    return item.recordKind === kind
  })

  if (!isSameKind) {
    return null
  }

  return kind
}

function upscaleTargets(items: HistoryItem[]): ImageGridItem[] {
  if (isEmpty(items) || items.length > HISTORY_BATCH_MAX) {
    return []
  }

  return items.filter((item): item is ImageGridItem => {
    return isImageItem(item) && !isNil(upscaleSourceSize(item))
  })
}

/**
 * Batch reference and the upscale panel entry for the current selection.
 */
export function useBatchTools(items: HistoryItem[]): BatchToolsState {
  const { upscaleSources } = useToolSources('image')
  const upscaleState = useToolRunKindState('upscale')

  const upscaleSource = pickToolSource({
    sources: upscaleSources,
    sourceKey: null,
    defaultModelId: DEFAULT_MODEL_ID_BY_ROLE.upscale,
  })

  const clearSelection = useSelectionStore((state) => {
    return state.clear
  })

  const closeSelection = clearSelection

  const kind = selectionKind(items)
  const cap = useReferenceCap(kind)
  const tab = useWorkspaceTab()

  const imageToolKind = useImageToolModeStore((state) => {
    return state.toolKind
  })

  const videoToolKind = useVideoToolModeStore((state) => {
    return state.toolKind
  })

  const toolKind = tab === 'video' ? videoToolKind : imageToolKind
  const isToolMode = !isNil(toolKind)
  const canReference = !isNil(kind) && cap.free > 0 && !isToolMode
  let referenceReason = cap.reason

  if (canReference) {
    referenceReason = null
  }

  if (isToolMode) {
    referenceReason = TOOL_REFERENCE_REASON
  }

  const isAllImages = !isEmpty(items) && items.every(isImageItem)
  const targets = upscaleTargets(items)

  const editedRecordIds = targets.flatMap((item) => {
    if (item.versionCount === 0) {
      return []
    }

    return [item.recordId]
  })

  useSelectedEditVersions({ recordIds: editedRecordIds })

  const canUpscale = isAllImages && !isEmpty(targets) && !isNil(upscaleSource)

  const upscaleReason = upscaleBlockReason({
    count: items.length,
    upscaleCount: targets.length,
    hasSource: !isNil(upscaleSource),
    isAllImages,
  })

  const reference = useAsyncAction(async () => {
    if (!canReference) {
      return
    }

    const batch = await addReferenceBatch(items, (item) => {
      return addReferenceToActiveBar(item, { isQuiet: true })
    })

    const text = referenceBatchText({
      batch,
      total: items.length,
      max: cap.max,
      modelTitle: cap.title,
    })

    if (!isNil(text)) {
      toast(text)
    }

    // Items that were not added stay selected, so a retry starts from them.
    useSelectionStore.getState().setMany(batch.doneIds, false)
  })

  return {
    canReference,
    referenceReason,
    canUpscale,
    upscaleReason,
    upscaleItems: targets,
    isRunning: upscaleState.isRunning || reference.isRunning,
    close: closeSelection,
    onReference: () => {
      void reference.run()
    },
  }
}
