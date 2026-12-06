'use client'

import { type PointerEvent, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'

import { maskBoundsOf, type MaskPoint } from './mask-area-geometry'

interface BrushDragState {
  startX: number
  startY: number
  width: number
  height: number
  next: MaskPoint
}

interface UseAreaBrushDragParams {
  areaId: string
  mask: Uint8Array | null
  rect: MaskAreaRect | null
  width: number
  height: number
  onSelect: (id: string) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onOutline: (rect: MaskAreaRect | null) => void
}

export interface AreaBrushDragHandlers {
  liveOffset: MaskPoint | null
  onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void
}

/**
 * Moves a brush layer by its number badge, in image fractions.
 * The mask commits once on release, so a move never rasterizes on pointermove.
 */
export function useAreaBrushDrag(params: UseAreaBrushDragParams): AreaBrushDragHandlers {
  const dragRef = useRef<BrushDragState | null>(null)
  const [liveOffset, setLiveOffset] = useState<MaskPoint | null>(null)
  const { areaId, mask, rect } = params

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.closest('[data-mask-image-box]')

    if (!(box instanceof HTMLElement)) {
      return
    }

    const bounds = box.getBoundingClientRect()

    if (bounds.width <= 0 || bounds.height <= 0) {
      return
    }

    event.stopPropagation()
    params.onSelect(areaId)
    event.currentTarget.setPointerCapture(event.pointerId)

    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      width: bounds.width,
      height: bounds.height,
      next: { x: 0, y: 0 },
    }

    params.onOutline(maskBoundsOf({ mask, rect, width: params.width, height: params.height }))
  }

  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current

    if (isNil(drag)) {
      return
    }

    const next = {
      x: (event.clientX - drag.startX) / drag.width,
      y: (event.clientY - drag.startY) / drag.height,
    }

    drag.next = next
    setLiveOffset(next)
  }

  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current

    dragRef.current = null
    setLiveOffset(null)
    params.onOutline(null)

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (!isNil(drag)) {
      params.onMoveArea(areaId, drag.next)
    }
  }

  return { liveOffset, onPointerDown, onPointerMove, onPointerUp }
}
