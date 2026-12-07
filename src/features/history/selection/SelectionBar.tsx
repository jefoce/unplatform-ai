'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { RecordKind } from '@/core/feed/grid-item'
import { toolKindsForMedia } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { openToolForItem } from '@/features/tools/open-tool-for-item'
import { ALL_ENABLED_TOOLS } from '@/features/tools/tool-menu-items'
import { type HistoryItem, isImageItem } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

import {
  confirmDelete,
  deleteSelected,
  downloadSelected,
  isDownloadable,
} from './selection-actions'
import { useSelectionStore } from './selection-store'
import { SelectionToolbar } from './SelectionToolbar'
import { useBatchTools } from './use-batch-tools'
import { useSelectedItems } from './use-selected-items'
import { useSelectionEscape } from './use-selection-escape'

interface SelectionBarProps {
  items: HistoryItem[]
  isFeedActive: boolean
}

function hasOnlyImages(items: HistoryItem[]): boolean {
  if (isEmpty(items)) {
    return false
  }

  return items.filter(isImageItem).length === items.length
}

interface SelectionToolAvailabilityParams {
  kind: RecordKind
  canUpscale: boolean
  singleItem: HistoryItem | undefined
}

/**
 * Tool state for a batch: upscale runs on many, every other tool on one item.
 */
function selectionToolAvailability(params: SelectionToolAvailabilityParams): ToolAvailability {
  const { kind, canUpscale, singleItem } = params
  const availability: ToolAvailability = { ...ALL_ENABLED_TOOLS }
  let upscaleReason: string | null = null
  let singleReason: string | null = null

  if (!canUpscale) {
    upscaleReason = `Select up to ${HISTORY_BATCH_MAX} images`
  }

  if (isNil(singleItem)) {
    singleReason = 'Runs on one item at a time'
  }

  for (const tool of toolKindsForMedia(kind)) {
    if (tool === 'upscale') {
      availability[tool] = { enabled: canUpscale, reason: upscaleReason }

      continue
    }

    availability[tool] = { enabled: !isNil(singleItem), reason: singleReason }
  }

  return availability
}

function openSelectionTool(singleItem: HistoryItem | undefined, tool: ToolKind): void {
  if (tool === 'upscale' || isNil(singleItem)) {
    return
  }

  openToolForItem({ item: singleItem, versionId: null, tool })
}

/**
 * Selection state and batch handlers for the floating toolbar.
 */
export function SelectionBar(props: SelectionBarProps) {
  const { items, isFeedActive } = props

  const ids = useSelectionStore((state) => {
    return state.ids
  })

  const clearSelection = useSelectionStore((state) => {
    return state.clear
  })

  const [busy, setBusy] = useState<'delete' | 'download' | null>(null)

  const { selectedItems, byId } = useSelectedItems(items, ids)
  const tools = useBatchTools(selectedItems)
  const isActive = ids.size > 0

  useSelectionEscape(clearSelection)

  if (!isFeedActive) {
    return null
  }

  const stack = [...ids].slice(-3).reverse()
  const isImageSelection = hasOnlyImages(selectedItems)
  const kind: RecordKind = isImageSelection ? 'image' : 'video'
  const completedCount = selectedItems.filter(isDownloadable).length
  const hasSingleItem = selectedItems.length === 1
  const singleItem = hasSingleItem ? selectedItems[0] : undefined

  const toolAvailability = selectionToolAvailability({
    kind,
    canUpscale: tools.canUpscale,
    singleItem,
  })

  const handleTool = openSelectionTool.bind(null, singleItem)

  const handleDownload = async () => {
    if (completedCount === 0) {
      return
    }

    setBusy('download')

    try {
      await downloadSelected(selectedItems)
      clearSelection()
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    const isConfirmed = await confirmDelete(selectedItems)

    if (!isConfirmed) {
      return
    }

    setBusy('delete')

    try {
      await deleteSelected(selectedItems)
      clearSelection()
    } catch (error) {
      toastError(error)
    } finally {
      setBusy(null)
    }
  }

  return (
    <SelectionToolbar
      isActive={isActive}
      count={ids.size}
      kind={kind}
      stack={stack}
      byId={byId}
      completedCount={completedCount}
      isBusy={!isNil(busy) || tools.isRunning}
      canReference={tools.canReference}
      referenceReason={tools.referenceReason}
      canUpscale={tools.canUpscale}
      upscaleItems={tools.upscaleItems}
      toolAvailability={toolAvailability}
      onTool={handleTool}
      onReference={tools.onReference}
      onDownload={handleDownload}
      onDelete={handleDelete}
      onClear={clearSelection}
    />
  )
}
