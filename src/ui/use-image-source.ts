'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { withQuery } from '@/lib/api/query'

const RETRY_DELAY_MS = 1000

type TimerId = ReturnType<typeof setTimeout>

interface ImageSourceState {
  src: string
  attempt: number
  isLoaded: boolean
  isFailed: boolean
}

interface ImageSourceResult {
  imageSrc: string
  isLoaded: boolean
  isFailed: boolean
  handleLoad: () => void
  handleError: () => void
}

/**
 * Tracks one image URL. On the first error it retries once after a second
 * with a cache-busting query, then reports the failure.
 */
export function useImageSource(src: string): ImageSourceResult {
  const [state, setState] = useState<ImageSourceState>({
    src,
    attempt: 0,
    isLoaded: false,
    isFailed: false,
  })

  const timer = useRef<TimerId | null>(null)
  const isCurrent = state.src === src
  const attempt = isCurrent ? state.attempt : 0
  const isLoaded = isCurrent ? state.isLoaded : false
  const isFailed = isCurrent ? state.isFailed : false

  useEffect(() => {
    return () => {
      if (!isNil(timer.current)) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [src])

  const handleLoad = useCallback(() => {
    setState({ src, attempt, isLoaded: true, isFailed: false })
  }, [attempt, src])

  const handleError = useCallback(() => {
    if (attempt > 0) {
      setState({ src, attempt, isLoaded: false, isFailed: true })

      return
    }

    timer.current = setTimeout(() => {
      timer.current = null
      setState({ src, attempt: 1, isLoaded: false, isFailed: false })
    }, RETRY_DELAY_MS)
  }, [attempt, src])

  let imageSrc = src

  if (attempt > 0) {
    imageSrc = withQuery(src, { retry: attempt })
  }

  return { imageSrc, isLoaded, isFailed, handleLoad, handleError }
}
