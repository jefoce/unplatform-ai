'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

export const BLUR_BAR_PREVIEW_HIDE_DELAY_MS = 300

type TimeoutId = ReturnType<typeof setTimeout>

export interface BlurPreviewVisibility {
  isVisible: boolean
  show: () => void
  hideSoon: () => void
  hideNow: () => void
}

/**
 * Hover visibility for the Blur preview. A short delay keeps it on while the
 * pointer crosses the gap to the options popover.
 */
export function useBlurPreviewVisibility(
  hideDelayMs = BLUR_BAR_PREVIEW_HIDE_DELAY_MS,
): BlurPreviewVisibility {
  const [isVisible, setIsVisible] = useState(false)
  const timer = useRef<TimeoutId | null>(null)

  const clearTimer = (): void => {
    if (!isNil(timer.current)) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }

  const show = (): void => {
    clearTimer()
    setIsVisible(true)
  }

  const hideSoon = (): void => {
    clearTimer()

    timer.current = setTimeout(() => {
      timer.current = null
      setIsVisible(false)
    }, hideDelayMs)
  }

  const hideNow = (): void => {
    clearTimer()
    setIsVisible(false)
  }

  useEffect(() => {
    return () => {
      if (!isNil(timer.current)) {
        clearTimeout(timer.current)
      }
    }
  }, [])

  return { isVisible, show, hideSoon, hideNow }
}
