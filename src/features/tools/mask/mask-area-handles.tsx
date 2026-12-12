'use client'

import type { PointerEvent } from 'react'

import { cn } from '@/lib/cn'

import { handleAnchorOf, MASK_AREA_HANDLES, type MaskAreaHandle } from './mask-area-geometry'

const HANDLE_CURSORS: Record<MaskAreaHandle, string> = {
  nw: 'cursor-nwse-resize',
  n: 'cursor-ns-resize',
  ne: 'cursor-nesw-resize',
  e: 'cursor-ew-resize',
  se: 'cursor-nwse-resize',
  s: 'cursor-ns-resize',
  sw: 'cursor-nesw-resize',
  w: 'cursor-ew-resize',
}

interface MaskAreaHandlesProps {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
}

/**
 * Eight free-aspect resize handles around a rect area.
 */
export function MaskAreaHandles(props: MaskAreaHandlesProps) {
  return MASK_AREA_HANDLES.map((handle) => {
    const anchor = handleAnchorOf(handle)

    return (
      <span
        key={handle}
        data-handle={handle}
        onPointerDown={props.onPointerDown}
        className={cn(
          'pointer-events-auto absolute z-20 size-2 -translate-x-1/2 -translate-y-1/2 rounded-none border border-accent bg-fg',
          HANDLE_CURSORS[handle],
        )}
        style={{ left: `${String(anchor.x * 100)}%`, top: `${String(anchor.y * 100)}%` }}
      />
    )
  })
}
