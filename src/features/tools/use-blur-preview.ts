'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'

import { blurPreviewCacheKey, type CachedPreview, readPreview } from './blur-preview-cache'
import { createPreviewRenderer, type PreviewRenderer } from './blur-preview-renderer'
import type { BlurPreviewState } from './blur-preview-state'
import { useBlurPreviewStore } from './blur-preview-store'

const EMPTY_PREVIEW: BlurPreviewState = {
  image: null,
  depth: null,
  focusDepth: null,
  isRunning: false,
  error: null,
  missingModelIds: [],
}

interface UseBlurPreviewParams {
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  strength: number
  focus: number | null
  isOpen: boolean
  attempt: number
  maxSide?: number
  isKeepPrevious?: boolean
  isPublish?: boolean
}

interface PublishCachedParams {
  cached: CachedPreview | undefined
  recordId: string | null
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
    if (isNil(cached)) {
      return
    }

    if (!isKeepPrevious) {
      useBlurPreviewStore.getState().resetTarget()
    }

    if (!isPublish || isNil(recordId)) {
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

interface PreviewSourceKeyParams {
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  maxSide: number
  attempt: number
}

function previewSourceKey(params: PreviewSourceKeyParams): string {
  const { recordId, uploadId, versionId, maxSide, attempt } = params

  if (!isNil(uploadId)) {
    return `upload:${uploadId}:${String(maxSide)}:${String(attempt)}`
  }

  return `${recordId ?? 'none'}:${versionId ?? 'cover'}:${String(maxSide)}:${String(attempt)}`
}

function cachedPreviewState(cached: CachedPreview): BlurPreviewState {
  return {
    image: cached.image,
    depth: cached.depth,
    focusDepth: cached.focusDepth,
    isRunning: false,
    error: null,
    missingModelIds: [],
  }
}

/**
 * Throttled Blur background preview for the version on stage.
 * `isKeepPrevious` holds the last image under the spinner, `isPublish` paints
 * the viewer stage.
 */
export function useBlurPreview(params: UseBlurPreviewParams): BlurPreviewState {
  const { recordId, uploadId, versionId, strength, focus, isOpen, attempt } = params
  const maxSide = params.maxSide ?? BLUR_PREVIEW_MAX_SIDE_PX
  const isKeepPrevious = params.isKeepPrevious === true
  const isPublish = params.isPublish !== false
  const [state, setState] = useState<BlurPreviewState>(EMPTY_PREVIEW)
  const [renderer, setRenderer] = useState<PreviewRenderer | null>(null)
  const optionsRef = useRef({ isKeepPrevious, isPublish })
  const sourceRef = useRef<string | null>(null)

  const canPreview = isOpen
  let cacheKey: string | null = null

  if (canPreview) {
    cacheKey = blurPreviewCacheKey({ recordId, uploadId, versionId, strength, focus, maxSide })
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

    if (!canPreview) {
      sourceRef.current = null
      renderer.cancel()

      if (!isKeepPrevious) {
        useBlurPreviewStore.getState().resetTarget()
      }

      return
    }

    const sourceKey = previewSourceKey({ recordId, uploadId, versionId, maxSide, attempt })

    const isSourceChange = sourceRef.current !== sourceKey

    sourceRef.current = sourceKey

    if (isSourceChange && !isKeepPrevious && isNil(cached)) {
      // The viewer drops the shown preview before the next source lands.
      useBlurPreviewStore.getState().resetTarget()
    }

    renderer.setTarget({ recordId, uploadId, versionId, strength, focus, maxSide, attempt })
  }, [
    renderer,
    canPreview,
    recordId,
    uploadId,
    versionId,
    strength,
    focus,
    maxSide,
    attempt,
    isKeepPrevious,
    cached,
  ])

  if (!canPreview) {
    return EMPTY_PREVIEW
  }

  if (!isNil(cached)) {
    return cachedPreviewState(cached)
  }

  return state
}
