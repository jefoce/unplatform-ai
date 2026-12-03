import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

/**
 * Grace period before an unhovered preview clears.
 */
export const HOVER_CLEAR_MS = 120

type TimerId = ReturnType<typeof setTimeout>

interface HoverPreview {
  hold: () => void
  release: () => void
}

/**
 * Keeps a hover preview across a short gap between rows.
 * The clear runs only after HOVER_CLEAR_MS with no row hovered.
 */
export function useHoverPreview(onClear: () => void): HoverPreview {
  const timer = useRef<TimerId | null>(null)
  const clearRef = useRef(onClear)

  useEffect(() => {
    clearRef.current = onClear
  }, [onClear])

  useEffect(() => {
    return () => {
      if (!isNil(timer.current)) {
        clearTimeout(timer.current)
      }
    }
  }, [])

  const cancel = (): void => {
    if (isNil(timer.current)) {
      return
    }

    clearTimeout(timer.current)
    timer.current = null
  }

  const hold = (): void => {
    cancel()
  }

  const release = (): void => {
    cancel()

    timer.current = setTimeout(() => {
      timer.current = null
      clearRef.current()
    }, HOVER_CLEAR_MS)
  }

  return { hold, release }
}
