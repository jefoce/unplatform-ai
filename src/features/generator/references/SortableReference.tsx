'use client'

import { type KeyboardEvent, useContext, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import {
  isReferenceReorderDrag,
  type PointerDragPayload,
} from '@/features/shared/pointer-drag-payload'
import { ReferenceReorderContext } from '@/features/shared/references/reference-reorder'
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { usePointerDrag, usePointerDropTarget } from '@/ui/use-pointer-drag'

import { ReferenceThumb } from './ReferenceThumb'

interface SortableReferenceProps {
  id: string
  upload?: UploadItem
  label?: string
  note?: string
  className?: string
  isUploadsLoading?: boolean
  isRemoveDisabled?: boolean
  removeHint?: string
  onOpenPreview?: () => void
  onRemove: () => void
  onVersionReplace?: (upload: UploadItem) => void
}

/**
 * Grid cell that owns the pointer reorder drag and the drop of other rows.
 */
export function SortableReference(props: SortableReferenceProps) {
  const { id, upload, label, note } = props
  const reorder = useContext(ReferenceReorderContext)
  const isDragging = !isNil(reorder) && reorder.activeId === id
  const canReorder = !isNil(reorder)
  const reorderPayload: PointerDragPayload = { kind: 'reference-reorder', refId: id }
  const elRef = useRef<HTMLDivElement>(null)
  const [announcement, setAnnouncement] = useState('')

  const handleDragStart = (): void => {
    reorder?.start(id)
  }

  const handleDragEnd = (): void => {
    reorder?.drop()
  }

  const handleDragCancel = (): void => {
    reorder?.cancel()
  }

  const handleHover = (payload: unknown): void => {
    if (!isReferenceReorderDrag(payload) || isNil(reorder)) {
      return
    }

    reorder.hover(payload.refId, id)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (isNil(reorder) || !event.altKey) {
      return
    }

    let delta = 0

    if (event.key === 'ArrowLeft') {
      delta = -1
    } else if (event.key === 'ArrowRight') {
      delta = 1
    } else {
      return
    }

    event.preventDefault()

    const to = reorder.moveBy(id, delta)

    if (to < 0) {
      return
    }

    const name = label ?? 'Reference'

    setAnnouncement(`${name} moved to position ${String(to + 1)}`)
  }

  let ghostSrc: string | undefined

  if (!isNil(upload)) {
    ghostSrc = thumbUrl({ ref: `uploads/${upload.id}`, w: 320 })
  }

  const drag = usePointerDrag({
    payload: reorderPayload,
    ghostSrc,
    ghostAttrs: { 'data-reference-overlay': '' },
    onStart: handleDragStart,
    onEnd: handleDragEnd,
    onCancel: handleDragCancel,
  })

  usePointerDropTarget({
    ref: elRef,
    accepts: isReferenceReorderDrag,
    onHover: handleHover,
  })

  const isAudio = upload?.kind === 'audio'
  const handlePointerDown = canReorder ? drag.onPointerDown : undefined
  const draggingMarker = isDragging ? 'true' : undefined

  return (
    <div
      ref={elRef}
      onPointerDown={handlePointerDown}
      onKeyDown={canReorder ? handleKeyDown : undefined}
      tabIndex={canReorder ? 0 : undefined}
      className={cn(
        isAudio && 'col-span-2 aspect-[2.12/1]',
        !isAudio && 'aspect-square',
        props.className,
        isDragging && 'rounded-xl opacity-30 outline-1 outline-accent/60',
      )}
      data-reference-id={id}
      data-reference-kind={upload?.kind}
      data-reference-dragging={draggingMarker}
    >
      <ReferenceThumb
        upload={upload}
        label={label}
        note={note}
        isUploadsLoading={props.isUploadsLoading}
        isRemoveDisabled={props.isRemoveDisabled}
        removeHint={props.removeHint}
        onOpenPreview={props.onOpenPreview}
        onRemove={props.onRemove}
        onVersionReplace={props.onVersionReplace}
      />

      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  )
}
