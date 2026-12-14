'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'

import { blurPreviewCacheKey, type CachedPreview, readPreview } from './blur-preview-cache'
import { createPreviewRenderer, type PreviewRenderer } from './blur-preview-renderer'
import { useBlurPreviewStore } from './blur-preview-store'

const EMPTY_PREVIEW: BlurPreviewState = {
  image: null,
  depth: null,
  focusDepth: null,
  isRunning: false,
  error: null,
}

interface UseBlurPreviewParams {
  recordId: string
  versionId: string | null
  strength: number
  focus: number | null
  isOpen: boolean
  maxSide?: number
  isKeepPrevious?: boolean
  isPublish?: boolean
}

export interface BlurPreviewState {
  image: string | null
  depth: string | null
  focusDepth: number | null
  isRunning: boolean
  error: string | null
}

interface PublishCachedParams {
  cached: CachedPreview | undefined
  recordId: string
  versionId: string | null
  isKeepPrevious: boolean
  isPublish: boolean
}

/**
 * Paints a cached frame at once, so a return to a visited value has no spinner.
 */
function usePublishCached(params: PublishCachedParams): void {
  const { cached, recordId, versionId, isKeepPrevious, isPublish } = params

  useEffect(() => {
    if (isNil(cached) || isNil(versionId)) {
      return
    }

    if (!isKeepPrevious) {
      useBlurPreviewStore.getState().resetTarget()
    }

    if (!isPublish) {
      return
    }

    useBlurPreviewStore.getState().show({
      recordId,
      versionId,
      image: cached.image,
      band: cached.band,
      depth: cached.depth,
      focusDepth: cached.focusDepth,
    })
  }, [cached, recordId, versionId, isKeepPrevious, isPublish])
}

/**
 * Throttled Blur background preview for the version on stage.
 * `isKeepPrevious` holds the last image under the spinner, `isPublish` paints
 * the viewer stage.
 */
export function useBlurPreview(params: UseBlurPreviewParams): BlurPreviewState {
  const { recordId, versionId, strength, focus, isOpen } = params
  const maxSide = params.maxSide ?? BLUR_PREVIEW_MAX_SIDE_PX
  const isKeepPrevious = params.isKeepPrevious === true
  const isPublish = params.isPublish !== false
  const [state, setState] = useState<BlurPreviewState>(EMPTY_PREVIEW)
  const [renderer, setRenderer] = useState<PreviewRenderer | null>(null)
  const optionsRef = useRef({ isKeepPrevious, isPublish })
  const sourceRef = useRef<string | null>(null)

  const canPreview = isOpen && !isNil(versionId)
  let cacheKey: string | null = null

  if (canPreview && !isNil(versionId)) {
    cacheKey = blurPreviewCacheKey({ recordId, versionId, strength, focus, maxSide })
  }

  let cached: CachedPreview | undefined

  if (!isNil(cacheKey)) {
    cached = readPreview(cacheKey)
  }

  usePublishCached({ cached, recordId, versionId, isKeepPrevious, isPublish })

  useEffect(() => {
    optionsRef.current = { isKeepPrevious, isPublish }
  }, [isKeepPrevious, isPublish])

  useEffect(() => {
    const next = createPreviewRenderer({
      isKeepPrevious: () => {
        return optionsRef.current.isKeepPrevious
      },
      isPublish: () => {
        return optionsRef.current.isPublish
      },
      setState,
    })

    setRenderer(next)

    return () => {
      next.cancel()
    }
  }, [setState])

  useEffect(() => {
    if (isNil(renderer)) {
      return
    }

    if (!canPreview || isNil(versionId)) {
      sourceRef.current = null
      renderer.cancel()

      if (!isKeepPrevious) {
        useBlurPreviewStore.getState().resetTarget()
      }

      return
    }

    const sourceKey = `${recordId}:${versionId}:${String(maxSide)}`
    const isSourceChange = sourceRef.current !== sourceKey

    sourceRef.current = sourceKey

    if (isSourceChange && !isKeepPrevious) {
      // The viewer drops the shown preview before the next source lands.
      useBlurPreviewStore.getState().resetTarget()
    }

    renderer.setTarget({ recordId, versionId, strength, focus, maxSide })
  }, [renderer, canPreview, recordId, versionId, strength, focus, maxSide, isKeepPrevious])

  if (!canPreview) {
    return EMPTY_PREVIEW
  }

  if (!isNil(cached)) {
    return {
      image: cached.image,
      depth: cached.depth,
      focusDepth: cached.focusDepth,
      isRunning: false,
      error: null,
    }
  }

  return state
}
