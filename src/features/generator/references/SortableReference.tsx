'use client'

import { type KeyboardEvent, useContext, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import {
  isReferenceReorderDrag,
  type PointerDragPayload,
} from '@/features/shared/pointer-drag-payload'
import {
  type ReferenceReorder,
  ReferenceReorderContext,
} from '@/features/shared/references/reference-reorder'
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
  onRelink?: () => void
  onRemove: () => void
  onVersionReplace?: (upload: UploadItem) => void
}

interface SortableClassParams {
  isAudio: boolean
  isDragging: boolean
  className?: string
}

function sortableClass(params: SortableClassParams): string {
  const { isAudio, isDragging, className } = params

  return cn(
    isAudio && 'col-span-2 aspect-[2.12/1]',
    !isAudio && 'aspect-square',
    className,
    isDragging && 'rounded-control opacity-30 outline-1 outline-accent/60',
  )
}

interface ReorderKeyParams {
  id: string
  label?: string
  reorder: ReferenceReorder
}

/**
 * Signed step for an Alt arrow key.
 * Returns 0 for every other key.
 */
function reorderStep(event: KeyboardEvent<HTMLDivElement>): number {
  if (!event.altKey) {
    return 0
  }

  if (event.key === 'ArrowLeft') {
    return -1
  }

  if (event.key === 'ArrowRight') {
    return 1
  }

  return 0
}

/**
 * Announcement after a keyboard move.
 * Empty when the tile did not move.
 */
function reorderAnnouncement(params: ReorderKeyParams, step: number): string {
  const { id, label, reorder } = params
  const to = reorder.moveBy(id, step)

  if (to < 0) {
    return ''
  }

  return `${label ?? 'Reference'} moved to position ${String(to + 1)}`
}

interface ReferenceKeyboard {
  announcement: string
  keyDownHandler: ((event: KeyboardEvent<HTMLDivElement>) => void) | undefined
  tabIndex: number | undefined
}

interface ReferenceKeyboardParams {
  reorder: ReferenceReorder | null
  id: string
  label?: string
}

/**
 * Alt arrow keyboard reorder for one tile.
 * Holds the announcement the live region reads.
 */
function useReferenceKeyboard(params: ReferenceKeyboardParams): ReferenceKeyboard {
  const { reorder, id, label } = params
  const [announcement, setAnnouncement] = useState('')

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = reorderStep(event)

    if (isNil(reorder) || step === 0) {
      return
    }

    event.preventDefault()

    const message = reorderAnnouncement({ id, label, reorder }, step)

    if (message !== '') {
      setAnnouncement(message)
    }
  }

  if (isNil(reorder)) {
    return { announcement, keyDownHandler: undefined, tabIndex: undefined }
  }

  return { announcement, keyDownHandler: handleKeyDown, tabIndex: 0 }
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

  const { announcement, keyDownHandler, tabIndex } = useReferenceKeyboard({
    reorder,
    id,
    label,
  })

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
      onKeyDown={keyDownHandler}
      tabIndex={tabIndex}
      className={sortableClass({ isAudio, isDragging, className: props.className })}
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
        onRelink={props.onRelink}
        onRemove={props.onRemove}
        onVersionReplace={props.onVersionReplace}
      />

      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  )
}
