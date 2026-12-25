'use client'

import { Blend } from 'lucide-react'

import type { EditorClip } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { secondsText } from '../panel/format-value'
import { useTransitionLength } from './use-transition-length'

/** `clip` is the one that comes in. */
interface TransitionMarkProps {
  clip: EditorClip
  frames: number
  fps: number

  /** Pixels of one frame. */
  perFrame: number
}

/** Shaded overlap at the start of a clip that comes in with a transition. Its edge sets the length. */
export function TransitionMark(props: TransitionMarkProps) {
  const { clip, frames, fps, perFrame } = props
  const { handlePointerDown, isDragging } = useTransitionLength({ clipId: clip.id, perFrame })

  return (
    <div
      data-transition-mark
      className="pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center justify-center border-r border-accent bg-accent/25"
      style={{ width: frames * perFrame }}
    >
      {!isDragging && <Blend size={12} className="shrink-0 text-accent" aria-hidden />}
      {isDragging && (
        <span className="rounded-chip bg-scrim px-1 text-3xs whitespace-nowrap text-fg tabular-nums">
          {secondsText(frames / fps)}
        </span>
      )}
      <div
        data-transition-length
        title="Drag to change the length"
        onPointerDown={handlePointerDown}
        className={cn(
          'pointer-events-auto absolute inset-y-0 -right-1.5 flex w-3 cursor-ew-resize touch-none items-center justify-center opacity-0 group-hover/clip:opacity-100',
          isDragging && 'opacity-100',
        )}
      >
        <span className="h-5 w-1 rounded-full bg-accent" />
      </div>
    </div>
  )
}
