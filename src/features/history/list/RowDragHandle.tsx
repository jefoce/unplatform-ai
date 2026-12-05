'use client'

import { type MouseEvent, type PointerEvent } from 'react'
import { GripVertical } from 'lucide-react'

import { cn } from '@/lib/cn'

import { COMPACT_ROUND_BUTTON_CLASSES, HOVER_REVEAL_CLASSES } from '../actions/card-action-styles'

interface RowDragHandleProps {
  onDrag: (event: PointerEvent<HTMLButtonElement>) => void
}

const DRAG_HANDLE_CLASSES = cn(
  'absolute top-1/2 left-2 z-30 -translate-y-1/2 cursor-grab touch-none active:cursor-grabbing',
  COMPACT_ROUND_BUTTON_CLASSES,
  HOVER_REVEAL_CLASSES,
)

function handleStopClick(event: MouseEvent<HTMLButtonElement>) {
  event.stopPropagation()
}

/**
 * Grip above the player that starts a reference drag from the list row.
 */
export function RowDragHandle(props: RowDragHandleProps) {
  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    props.onDrag(event)
  }

  return (
    <button
      type="button"
      aria-label="Drag as reference"
      data-drag-handle=""
      draggable={false}
      onClick={handleStopClick}
      onPointerDown={handlePointerDown}
      className={DRAG_HANDLE_CLASSES}
    >
      <GripVertical size={12} aria-hidden />
    </button>
  )
}
