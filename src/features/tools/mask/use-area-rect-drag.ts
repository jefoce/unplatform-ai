'use client'

import { type PointerEvent, type RefObject, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'

import { maskBoundsOf } from './mask-area-geometry'
import type { MaskAreaItem } from './mask-area-model'

const MIN_SIZE = 0.01

interface RectDragState {
  handle: string
  startX: number
  startY: number
  rect: MaskAreaRect
  nextRect: MaskAreaRect | null
}

interface ResizedRectParams {
  start: MaskAreaRect
  handle: string
  dx: number
  dy: number
}

interface UseAreaRectDragParams {
  area: MaskAreaItem
  width: number
  height: number
  layerRef: RefObject<HTMLDivElement | null>
  onSelect: (id: string) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onOutline: (rect: MaskAreaRect | null) => void
}

export interface AreaRectDragHandlers {
  liveRect: MaskAreaRect | null
  onPointerDown: (event: PointerEvent<HTMLElement>) => void
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void
}

function sameRect(left: MaskAreaRect, right: MaskAreaRect): boolean {
  const epsilon = 1e-6

  return (
    Math.abs(left.x - right.x) < epsilon &&
    Math.abs(left.y - right.y) < epsilon &&
    Math.abs(left.w - right.w) < epsilon &&
    Math.abs(left.h - right.h) < epsilon
  )
}

function clampRect(rect: MaskAreaRect): MaskAreaRect {
  const x = Math.max(0, Math.min(1 - MIN_SIZE, rect.x))
  const y = Math.max(0, Math.min(1 - MIN_SIZE, rect.y))
  const w = Math.max(MIN_SIZE, Math.min(1 - x, rect.w))
  const h = Math.max(MIN_SIZE, Math.min(1 - y, rect.h))

  return { x, y, w, h }
}

function resizedRect(params: ResizedRectParams): MaskAreaRect {
  const { start, handle, dx, dy } = params

  let left = start.x
  let top = start.y
  let right = start.x + start.w
  let bottom = start.y + start.h

  if (handle.includes('w')) {
    left = start.x + dx
  }

  if (handle.includes('e')) {
    right = start.x + start.w + dx
  }

  if (handle.includes('n')) {
    top = start.y + dy
  }

  if (handle.includes('s')) {
    bottom = start.y + start.h + dy
  }

  return clampRect({ x: left, y: top, w: right - left, h: bottom - top })
}

/**
 * Drag body and resize handles for a rect area, in image fractions.
 * The box follows the pointer and the area mask commits once on release,
 * so a pointermove never rasterizes the full canvas.
 */
export function useAreaRectDrag(params: UseAreaRectDragParams): AreaRectDragHandlers {
  const dragRef = useRef<RectDragState | null>(null)
  const [liveRect, setLiveRect] = useState<MaskAreaRect | null>(null)
  const { area, width, height, layerRef } = params

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const { rect, mask } = area

    if (isNil(rect)) {
      return
    }

    const bounds = layerRef.current?.parentElement?.getBoundingClientRect()

    if (isNil(bounds) || bounds.width <= 0 || bounds.height <= 0) {
      return
    }

    event.stopPropagation()
    params.onSelect(area.id)
    event.currentTarget.setPointerCapture(event.pointerId)

    const handle = event.currentTarget.dataset.handle ?? 'body'

    dragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      rect,
      nextRect: null,
    }

    params.onOutline(maskBoundsOf({ mask, rect, width, height }))
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current

    if (isNil(drag)) {
      return
    }

    // A resize or refit during the drag changes the box, so read it at move time.
    const bounds = layerRef.current?.parentElement?.getBoundingClientRect()

    if (isNil(bounds) || bounds.width <= 0 || bounds.height <= 0) {
      return
    }

    const dx = (event.clientX - drag.startX) / bounds.width
    const dy = (event.clientY - drag.startY) / bounds.height

    let next: MaskAreaRect

    if (drag.handle === 'body') {
      next = {
        x: drag.rect.x + dx,
        y: drag.rect.y + dy,
        w: drag.rect.w,
        h: drag.rect.h,
      }
    } else {
      next = resizedRect({ start: drag.rect, handle: drag.handle, dx, dy })
    }

    drag.nextRect = next
    setLiveRect(next)
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current

    dragRef.current = null
    setLiveRect(null)
    params.onOutline(null)

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    // A drag that returns to the start needs no raster, so the mask stays byte for byte.
    if (!isNil(drag?.nextRect) && !isNil(area.rect) && !sameRect(drag.nextRect, area.rect)) {
      params.onUpdateRect(area.id, drag.nextRect)
    }
  }

  return { liveRect, onPointerDown, onPointerMove, onPointerUp }
}
