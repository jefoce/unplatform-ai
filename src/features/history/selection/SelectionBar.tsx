'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { HISTORY_BATCH_MAX } from '@/core/constants'
import type { RecordKind } from '@/core/feed/grid-item'
import { type UpscaleRunRequest } from '@/features/tools/upscale-action'
import { UpscaleDownloadDialog } from '@/features/tools/upscale-download-dialog'
import { useUpscaleRun } from '@/features/tools/use-upscale-run'
import { type HistoryItem, type ImageGridItem, isImageItem } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

import {
  confirmDelete,
  deleteSelected,
  downloadSelected,
  isDownloadable,
} from './selection-actions'
import { useSelectionStore } from './selection-store'
import { SelectionToolbar } from './SelectionToolbar'
import { useSelectedItems } from './use-selected-items'
import { useSelectionEscape } from './use-selection-escape'

interface SelectionBarProps {
  items: HistoryItem[]
}

function upscaleTargets(items: HistoryItem[]): ImageGridItem[] {
  if (items.length === 0 || items.length > HISTORY_BATCH_MAX) {
    return []
  }

  const images = items.filter(isImageItem)

  if (images.length !== items.length) {
    return []
  }

  return images
}

function toUpscaleRequest(item: ImageGridItem): UpscaleRunRequest {
  return { item, scale: 4 }
}

/**
 * Selection state and batch handlers for the floating toolbar.
 */
export function SelectionBar(props: SelectionBarProps) {
  const { items } = props

  const ids = useSelectionStore((state) => {
    return state.ids
  })

  const clearSelection = useSelectionStore((state) => {
    return state.clear
  })

  const [busy, setBusy] = useState<'delete' | 'download' | null>(null)
  const upscale = useUpscaleRun()

  const { selectedItems, byId } = useSelectedItems(items, ids)
  const isActive = ids.size > 0

  useSelectionEscape(clearSelection)

  const stack = [...ids].slice(-3).reverse()
  const isImageSelection = selectedItems.length > 0 && selectedItems.every(isImageItem)
  const kind: RecordKind = isImageSelection ? 'image' : 'video'

  const completedCount = selectedItems.filter(isDownloadable).length
  const targets = upscaleTargets(selectedItems)
  const canUpscale = targets.length > 0

  const handleDownload = async () => {
    if (completedCount === 0) {
      return
    }

    setBusy('download')

    try {
      await downloadSelected(selectedItems)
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

  const handleUpscale = () => {
    if (targets.length === 0) {
      return
    }

    void upscale.run(targets.map(toUpscaleRequest))
    clearSelection()
  }

  return (
    <>
      <SelectionToolbar
        isActive={isActive}
        count={ids.size}
        kind={kind}
        stack={stack}
        byId={byId}
        completedCount={completedCount}
        isBusy={!isNil(busy) || upscale.isRunning}
        canUpscale={canUpscale}
        isUpscaling={upscale.isRunning}
        onUpscale={handleUpscale}
        onDownload={handleDownload}
        onDelete={handleDelete}
        onClear={clearSelection}
      />
      {upscale.isDialogOpen && (
        <UpscaleDownloadDialog
          onOpenChange={upscale.onDialogOpenChange}
          onReady={upscale.onModelReady}
        />
      )}
    </>
  )
}
