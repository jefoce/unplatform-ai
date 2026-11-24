'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskRefItem } from '@/features/shared/mask-refs-store'
import { ReferenceTileList } from '@/features/shared/references/ReferenceTileList'
import { Button } from '@/ui/Button'
import { Modal } from '@/ui/Modal'

import { EditorDropHighlight } from './editor-drop-highlight'
import { type MaskRefRow, MaskRefRowTile } from './mask-ref-row-tile'
import { useEditorDropTarget } from './use-editor-drop-target'

interface MaskRefsAreaProps {
  refs: MaskRefItem[]
  refUsage: Record<string, number>
  onRemove: (id: string) => void
}

/**
 * References in the open mask editor, with their area usage.
 */
export function MaskRefsArea(props: MaskRefsAreaProps) {
  const { refs, refUsage: usage } = props
  const [pendingId, setPendingId] = useState<string | null>(null)
  const dropTarget = useEditorDropTarget({})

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
    return <MaskRefRowTile key={row.id} row={row} onRequestRemove={setPendingId} />
  }

  return (
    <div
      data-mask-refs-area
      onDragOver={dropTarget.handleDragOver}
      onDragLeave={dropTarget.handleDragLeave}
      onDrop={dropTarget.handleDrop}
      className="relative flex min-h-16 items-center gap-2 px-1"
    >
      <EditorDropHighlight isActive={dropTarget.isDragging} isOver={dropTarget.isOver} />
      {refs.length === 0 && (
        <div
          className="flex min-h-20 flex-1 items-center justify-center rounded-lg px-3 text-center"
          style={{ outline: '1px dashed var(--color-line-strong)', outlineOffset: '-1px' }}
        >
          <p className="text-xs text-fg-3">Drag images onto the image to place them</p>
        </div>
      )}

      {refs.length > 0 && (
        <ReferenceTileList layout="row" items={rows} renderTile={handleRenderTile} />
      )}

      <Modal
        open={!isNil(pendingId)}
        onOpenChange={handleOpenChange}
        label="Remove reference"
        className="w-100"
      >
        <div className="p-5">
          <h2 className="text-sm font-semibold text-fg">Remove reference</h2>
          <p className="mt-2 text-sm text-fg-2">
            {`Remove this reference and its ${String(pendingCount)} areas?`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button size="footer" variant="soft" onClick={handleCancel}>
              Cancel
            </Button>
            <Button size="footer" variant="danger" onClick={handleConfirm}>
              Remove
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
