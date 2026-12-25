'use client'

import { useCallback, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

/** Distance from the press, in screen pixels. */
export interface GestureMove {
  dx: number
  dy: number
  event: PointerEvent
}

export interface GestureHandlers {
  onStart?: () => void
  onMove: (move: GestureMove) => void
  onEnd: () => void
  onCancel: () => void
}

const ACTIVATION_PX = 3

/** Press, move, release on one element. Escape cancels. A press without a move stays a click. */
export function useGesture(handlers: GestureHandlers) {
  const latest = useRef(handlers)
  const stop = useRef<(() => void) | null>(null)

  useEffect(() => {
    latest.current = handlers
  })

  useEffect(() => {
    return () => {
      stop.current?.()
    }
  }, [])

  return useCallback((press: React.PointerEvent<Element>) => {
    if (press.button !== 0 || !isNil(stop.current)) {
      return
    }

    press.stopPropagation()

    const { clientX, clientY, pointerId } = press
    const controller = new AbortController()
    const options = { signal: controller.signal }
    let isActive = false

    const finish = (isCancelled: boolean): void => {
      controller.abort()
      stop.current = null

      if (!isActive) {
        return
      }

      if (isCancelled) {
        latest.current.onCancel()
      } else {
        latest.current.onEnd()
      }
    }

    const handleMove = (event: PointerEvent): void => {
      if (event.pointerId !== pointerId) {
        return
      }

      const dx = event.clientX - clientX
      const dy = event.clientY - clientY

      if (!isActive && Math.hypot(dx, dy) < ACTIVATION_PX) {
        return
      }

      if (!isActive) {
        isActive = true
        latest.current.onStart?.()
      }

      latest.current.onMove({ dx, dy, event })
    }

    const handleUp = (event: PointerEvent): void => {
      if (event.pointerId === pointerId) {
        finish(event.type === 'pointercancel')
      }
    }

    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        finish(true)
      }
    }

    stop.current = () => {
      finish(true)
    }

    window.addEventListener('pointermove', handleMove, options)
    window.addEventListener('pointerup', handleUp, options)
    window.addEventListener('pointercancel', handleUp, options)
    window.addEventListener('keydown', handleKey, { ...options, capture: true })
  }, [])
}
