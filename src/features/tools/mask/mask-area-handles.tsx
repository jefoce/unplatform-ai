'use client'

import type { PointerEvent } from 'react'

import { cn } from '@/lib/cn'

type HandleKey = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

const HANDLES: HandleKey[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

const HANDLE_CLASSES: Record<HandleKey, string> = {
  nw: 'top-0 left-0 -translate-1/2 cursor-nwse-resize',
  n: 'top-0 left-1/2 -translate-1/2 cursor-ns-resize',
  ne: 'top-0 right-0 translate-1/2 cursor-nesw-resize',
  e: 'top-1/2 right-0 translate-1/2 cursor-ew-resize',
  se: 'right-0 bottom-0 translate-1/2 cursor-nwse-resize',
  s: 'bottom-0 left-1/2 translate-1/2 cursor-ns-resize',
  sw: 'bottom-0 left-0 translate-1/2 cursor-nesw-resize',
  w: 'top-1/2 left-0 -translate-1/2 cursor-ew-resize',
}

interface MaskAreaHandlesProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
}

/**
 * Eight free-aspect resize handles around a rect area.
 */
export function MaskAreaHandles(props: MaskAreaHandlesProps) {
  return HANDLES.map((handle) => {
    return (
      <span
        key={handle}
        data-handle={handle}
        onPointerDown={props.onPointerDown}
        className={cn(
          'pointer-events-auto absolute z-20 size-2 rounded-full border border-accent bg-page',
          HANDLE_CLASSES[handle],
        )}
      />
    )
  })
}
