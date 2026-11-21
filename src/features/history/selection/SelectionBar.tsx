'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import { MattingDownloadDialog } from '@/features/tools/matting-download-dialog'
import { UpscaleDownloadDialog } from '@/features/tools/upscale-download-dialog'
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
}

function hasOnlyImages(items: HistoryItem[]): boolean {
  if (isEmpty(items)) {
    return false
  }

  return items.filter(isImageItem).length === items.length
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

  const { selectedItems, byId } = useSelectedItems(items, ids)
  const tools = useBatchTools(selectedItems)
  const isActive = ids.size > 0

  useSelectionEscape(clearSelection)

  const stack = [...ids].slice(-3).reverse()
  const isImageSelection = hasOnlyImages(selectedItems)
  const kind: RecordKind = isImageSelection ? 'image' : 'video'
  const completedCount = selectedItems.filter(isDownloadable).length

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

  return (
    <>
      <SelectionToolbar
        isActive={isActive}
        count={ids.size}
        kind={kind}
        stack={stack}
        byId={byId}
        completedCount={completedCount}
        isBusy={!isNil(busy) || tools.isRunning}
        canUpscale={tools.canUpscale}
        isUpscaling={tools.isUpscaling}
        canRemoveBackground={tools.canRemoveBackground}
        isRemovingBackground={tools.isRemovingBackground}
        onUpscale={tools.onUpscale}
        onRemoveBackground={tools.onRemoveBackground}
        onDownload={handleDownload}
        onDelete={handleDelete}
        onClear={clearSelection}
      />
      {tools.upscaleDialog.isOpen && (
        <UpscaleDownloadDialog
          modelId={tools.upscaleDialog.modelId}
          onOpenChange={tools.upscaleDialog.onOpenChange}
          onReady={tools.upscaleDialog.onReady}
        />
      )}
      {tools.mattingDialog.isOpen && (
        <MattingDownloadDialog
          modelId={tools.mattingDialog.modelId}
          onOpenChange={tools.mattingDialog.onOpenChange}
          onReady={tools.mattingDialog.onReady}
        />
      )}
    </>
  )
}
