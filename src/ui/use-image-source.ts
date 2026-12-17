'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { withQuery } from '@/lib/api/query'

const RETRY_DELAY_MS = 1000
const MAX_LOADED_URLS = 2000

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
 * URLs already loaded this session in insertion order, so the oldest drops first.
 */
const loadedUrls = new Map<string, true>()

function rememberLoadedUrl(src: string): void {
  loadedUrls.delete(src)
  loadedUrls.set(src, true)

  while (loadedUrls.size > MAX_LOADED_URLS) {
    const oldest = loadedUrls.keys().next().value

    if (isNil(oldest)) {
      return
    }

    loadedUrls.delete(oldest)
  }
}

/**
 * Tracks one image URL. On the first error it retries once after a second
 * with a cache-busting query, then reports the failure.
 */
export function useImageSource(src: string): ImageSourceResult {
  const [state, setState] = useState<ImageSourceState>({
    src,
    attempt: 0,
    isLoaded: loadedUrls.has(src),
    isFailed: false,
  })

  const timer = useRef<TimerId | null>(null)
  const isCurrent = state.src === src
  const attempt = isCurrent ? state.attempt : 0
  const isFailed = isCurrent ? state.isFailed : false
  let isLoaded = state.isLoaded

  if (!isCurrent) {
    isLoaded = loadedUrls.has(src)
  }

  useEffect(() => {
    return () => {
      if (!isNil(timer.current)) {
        clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [src])

  let imageSrc = src

  if (attempt > 0) {
    imageSrc = withQuery(src, { retry: attempt })
  }

  const handleLoad = useCallback(() => {
    rememberLoadedUrl(imageSrc)
    setState({ src, attempt, isLoaded: true, isFailed: false })
  }, [attempt, imageSrc, src])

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

  return { imageSrc, isLoaded, isFailed, handleLoad, handleError }
}
