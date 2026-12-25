'use client'

import { type RefObject, useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { isNil } from 'lodash-es'

import {
  beginDrag,
  type BeginDragParams,
  type DragPoint,
  getIsDragging,
  getServerIsDragging,
  type PointerDragSource,
  type PointerDropTarget,
  registerDropTarget,
  subscribeDragging,
} from './pointer-drag-controller'

export interface PointerDragBinding {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
}

export interface PointerDropTargetParams {
  ref: RefObject<Element | null>
  accepts: (payload: unknown) => boolean
  onDrop?: (payload: unknown, point: DragPoint) => void
  onHover?: (payload: unknown, point: DragPoint) => void
  onLeave?: () => void
}

/**
 * True while a pointer drag has crossed the activation distance.
 */
export function usePointerDragActive(): boolean {
  return useSyncExternalStore(subscribeDragging, getIsDragging, getServerIsDragging)
}

/**
 * Turns one element into a drag source.
 * The drag starts after a short movement, so a plain click still works.
 */
export function usePointerDrag(source: PointerDragSource): PointerDragBinding {
  const sourceRef = useRef(source)

  useEffect(() => {
    sourceRef.current = source
  })

  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0) {
      return
    }

    event.preventDefault()

    beginDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      source: sourceRef.current,
      el: event.currentTarget,
    } satisfies BeginDragParams)
  }, [])

  return { onPointerDown }
}

/**
 * Registers the element behind a ref as a drop target while it is mounted.
 */
export function usePointerDropTarget(params: PointerDropTargetParams): void {
  const paramsRef = useRef(params)
  const registeredRef = useRef<Element | null>(null)
  const unregisterRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    paramsRef.current = params
  })

  useEffect(() => {
    const el = params.ref.current

    if (el === registeredRef.current) {
      return
    }

    unregisterRef.current?.()
    unregisterRef.current = null
    registeredRef.current = el

    if (isNil(el)) {
      return
    }

    const target: PointerDropTarget = {
      el,
      accepts: (payload) => {
        return paramsRef.current.accepts(payload)
      },
      onHover: (payload, point) => {
        paramsRef.current.onHover?.(payload, point)
      },
      onLeave: () => {
        paramsRef.current.onLeave?.()
      },
      onDrop: (payload, point) => {
        paramsRef.current.onDrop?.(payload, point)
      },
    }

    unregisterRef.current = registerDropTarget(target)
  })

  useEffect(() => {
    return () => {
      unregisterRef.current?.()
      unregisterRef.current = null
      // Strict mode runs effects twice on one element. The second run has to register it again.
      registeredRef.current = null
    }
  }, [])
}
