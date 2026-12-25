'use client'

import type { ClipEdge } from '@/core/editor/edits'
import { cn } from '@/lib/cn'

import { useClipTrim } from './use-clip-trim'

interface TrimHandleProps {
  clipId: string
  edge: ClipEdge
  isSelected: boolean
}

const EDGE_CLASSES = {
  start: 'left-0 rounded-l-chip',
  end: 'right-0 rounded-r-chip',
} satisfies Record<ClipEdge, string>

/** Grip at a clip edge. It shows on hover and on the selected clip. */
export function TrimHandle(props: TrimHandleProps) {
  const { clipId, edge, isSelected } = props
  const handlePointerDown = useClipTrim(clipId, edge)
  const toneClass = isSelected ? 'bg-accent opacity-100' : 'bg-fg/60 opacity-0'

  return (
    <div
      data-trim={edge}
      onPointerDown={handlePointerDown}
      className={cn(
        'absolute inset-y-0 z-10 flex w-2 cursor-ew-resize touch-none items-center justify-center group-hover/clip:opacity-100',
        EDGE_CLASSES[edge],
        toneClass,
      )}
    >
      <span className="h-4 w-0.5 rounded-full bg-on-accent" />
    </div>
  )
}
