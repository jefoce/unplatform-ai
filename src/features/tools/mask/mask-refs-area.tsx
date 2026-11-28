'use client'

import { type DragEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import { readMediaDrag } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { MaskRefItem } from '@/features/shared/mask-refs-store'
import { ReferenceTileList } from '@/features/shared/references/ReferenceTileList'
import { currentMediaDragPayload } from '@/lib/media-drag'
import { toastError } from '@/lib/notify'

import { allowMediaDrop } from './drag-drop'
import { EditorDropHighlight } from './editor-drop-highlight'
import { MaskRefRemoveDialog } from './mask-ref-remove-dialog'
import { type MaskRefRow, MaskRefRowTile } from './mask-ref-row-tile'
import { resolveMediaDrag } from './resolve-media-drag'
import { useEditorDropTarget } from './use-editor-drop-target'

interface MaskRefsAreaProps {
  refs: MaskRefItem[]
  refUsage: Record<string, number>
  areaNumbers: Record<string, number[]>
  onAddRef: (item: UploadItem) => void
  onRemove: (id: string) => void
  onReplaceVersion: (id: string, item: UploadItem) => void
}

interface DroppedRefParams {
  event: DragEvent<HTMLDivElement>
  onAddRef: (item: UploadItem) => void
}

function addDroppedRef(params: DroppedRefParams): void {
  const { event, onAddRef } = params

  allowMediaDrop(event)

  // WKWebView can return empty custom data on drop. The dragstart payload is the fallback.
  const payload = currentMediaDragPayload() ?? readMediaDrag(event.dataTransfer)

  if (isNil(payload)) {
    return
  }

  resolveMediaDrag(payload)
    .then((item) => {
      if (!isNil(item)) {
        onAddRef(item)
      }
    })
    .catch((error) => {
      toastError(error, 'Could not add this reference')
    })
}

/**
 * References in the open mask editor, with their area numbers.
 */
export function MaskRefsArea(props: MaskRefsAreaProps) {
  const { refs, refUsage: usage, areaNumbers } = props
  const [pendingId, setPendingId] = useState<string | null>(null)

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    addDroppedRef({ event, onAddRef: props.onAddRef })
  }

  const dropTarget = useEditorDropTarget({ onDrop: handleDrop })

  let pendingCount = 0

  if (!isNil(pendingId)) {
    pendingCount = usage[pendingId] ?? 0
  }

  const rows: MaskRefRow[] = refs.map((item, index) => {
    return {
      id: item.id,
      label: item.label,
      index,
      usageCount: usage[item.id] ?? 0,
      areaNumbers: areaNumbers[item.id] ?? [],
      upload: item.upload,
    }
  })

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setPendingId(null)
    }
  }

  const handleCancel = () => {
    setPendingId(null)
  }

  const handleConfirm = () => {
    if (isNil(pendingId)) {
      return
    }

    const id = pendingId

    setPendingId(null)
    props.onRemove(id)
  }

  const handleRenderTile = (row: MaskRefRow) => {
    return (
      <MaskRefRowTile
        key={row.id}
        row={row}
        onRequestRemove={setPendingId}
        onReplaceVersion={props.onReplaceVersion}
      />
    )
  }

  return (
    <div
      data-mask-refs-area
      onDragEnter={dropTarget.handleDragEnter}
      onDragOver={dropTarget.handleDragOver}
      onDragLeave={dropTarget.handleDragLeave}
      onDrop={dropTarget.handleDrop}
      className="relative flex h-18 items-start gap-2 px-1"
    >
      <EditorDropHighlight isActive={dropTarget.isDragging} isOver={dropTarget.isOver} />
      {refs.length === 0 && (
        <div className="flex h-full flex-1 items-center justify-center rounded-lg border border-line-strong px-3 text-center">
          <p className="text-xs text-fg-3">Drag a reference here or onto the image</p>
        </div>
      )}

      {refs.length > 0 && (
        <ReferenceTileList layout="row" items={rows} renderTile={handleRenderTile} />
      )}

      <MaskRefRemoveDialog
        isOpen={!isNil(pendingId)}
        areaCount={pendingCount}
        onOpenChange={handleOpenChange}
        onCancel={handleCancel}
        onConfirm={handleConfirm}
      />
    </div>
  )
}
