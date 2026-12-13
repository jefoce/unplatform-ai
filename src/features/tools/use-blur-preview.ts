'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { BlurPreviewRequest } from '@/core/tools/blur-background'
import { previewBlur } from '@/lib/api/tools'

import { useBlurPreviewStore } from './blur-preview-store'

/**
 * Coalesces a version switch storm into one request for the final version.
 * A 150 ms window let a slow switch send a request per version, and the final
 * waited behind them on the one local tool slot.
 */
const BLUR_PREVIEW_DEBOUNCE_MS = 300

const PREVIEW_CACHE_LIMIT = 8

const EMPTY_PREVIEW: BlurPreviewState = { image: null, isRunning: false, error: null }

interface CachedPreview {
  image: string
  band: string | null
}

const previewCache = new Map<string, CachedPreview>()

interface BlurPreviewCacheKeyParams {
  recordId: string
  versionId: string
  strength: number
  focus: number | null
  maxSide?: number
}

/**
 * One resolved preview per source version, strength, focus and render side.
 */
export function blurPreviewCacheKey(params: BlurPreviewCacheKeyParams): string {
  const { recordId, versionId, strength, focus } = params
  const maxSide = params.maxSide ?? BLUR_PREVIEW_MAX_SIDE_PX
  let focusKey = 'auto'

  if (!isNil(focus)) {
    focusKey = String(focus)
  }

  return `${recordId}:${versionId}:${String(strength)}:${focusKey}:${String(maxSide)}`
}

export function clearBlurPreviewCache(): void {
  previewCache.clear()
}

function rememberPreview(key: string, preview: CachedPreview): void {
  previewCache.set(key, preview)

  if (previewCache.size <= PREVIEW_CACHE_LIMIT) {
    return
  }

  const oldest = previewCache.keys().next().value

  if (!isNil(oldest)) {
    previewCache.delete(oldest)
  }
}

interface PreviewRequestParams {
  recordId: string
  versionId: string
  strength: number
  focus: number | null
  maxSide: number
}

function previewRequestOf(params: PreviewRequestParams): BlurPreviewRequest {
  const { recordId, versionId, strength, focus, maxSide } = params

  const request: BlurPreviewRequest = {
    recordId,
    versionId,
    strength,
    maxSide,
  }

  if (!isNil(focus)) {
    request.focus = focus
  }

  return request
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
  isRunning: boolean
  error: string | null
}

interface LoadPreviewParams {
  request: BlurPreviewRequest
  signal: AbortSignal
  isCurrent: () => boolean
  cacheKey: string
  isPublish: boolean
  onDone: (image: string) => void
  onFailed: (error: string) => void
}

async function loadPreview(params: LoadPreviewParams): Promise<void> {
  const { request, signal, isCurrent, cacheKey, isPublish, onDone, onFailed } = params

  try {
    const result = await previewBlur(request, signal)

    if (signal.aborted || !isCurrent()) {
      return
    }

    rememberPreview(cacheKey, { image: result.image, band: result.band ?? null })
    onDone(result.image)

    if (!isPublish) {
      return
    }

    useBlurPreviewStore.getState().show({
      recordId: request.recordId,
      versionId: request.versionId,
      image: result.image,
      band: result.band ?? null,
    })
  } catch (error) {
    if (signal.aborted || !isCurrent()) {
      return
    }

    onFailed(messageOf(error))
  }
}

interface GenerationRef {
  current: number
}

interface SchedulePreviewParams {
  recordId: string
  versionId: string
  strength: number
  focus: number | null
  maxSide: number
  isKeepPrevious: boolean
  isPublish: boolean
  generation: GenerationRef
  setState: (update: (previous: BlurPreviewState) => BlurPreviewState) => void
}

function schedulePreview(params: SchedulePreviewParams): () => void {
  const { recordId, versionId, strength, focus, maxSide, isKeepPrevious, isPublish } = params
  const { generation } = params
  const { setState } = params
  const current = generation.current
  const controller = new AbortController()

  const handleDone = (image: string): void => {
    setState(() => {
      return { image, isRunning: false, error: null }
    })
  }

  const handleFailed = (error: string): void => {
    setState((previous) => {
      let image = null

      if (isKeepPrevious) {
        image = previous.image
      }

      return { image, isRunning: false, error }
    })
  }

  const timer = setTimeout(() => {
    setState((previous) => {
      if (isKeepPrevious) {
        return { ...previous, isRunning: true, error: null }
      }

      return { image: null, isRunning: true, error: null }
    })

    void loadPreview({
      request: previewRequestOf({ recordId, versionId, strength, focus, maxSide }),
      signal: controller.signal,
      isCurrent: () => {
        return generation.current === current
      },
      cacheKey: blurPreviewCacheKey({ recordId, versionId, strength, focus, maxSide }),
      isPublish,
      onDone: handleDone,
      onFailed: handleFailed,
    })
  }, BLUR_PREVIEW_DEBOUNCE_MS)

  return () => {
    clearTimeout(timer)
    controller.abort()
  }
}

/**
 * Debounced Blur background preview for the version on stage.
 * `isKeepPrevious` holds the last image under the spinner, `isPublish` paints
 * the viewer stage.
 */
export function useBlurPreview(params: UseBlurPreviewParams): BlurPreviewState {
  const { recordId, versionId, strength, focus, isOpen, isKeepPrevious, isPublish } = params
  const maxSide = params.maxSide ?? BLUR_PREVIEW_MAX_SIDE_PX
  const [state, setState] = useState<BlurPreviewState>(EMPTY_PREVIEW)
  const generation = useRef(0)
  const canPreview = isOpen && !isNil(versionId)
  let cacheKey: string | null = null

  if (canPreview && !isNil(versionId)) {
    cacheKey = blurPreviewCacheKey({ recordId, versionId, strength, focus, maxSide })
  }

  let cached: CachedPreview | undefined

  if (!isNil(cacheKey)) {
    cached = previewCache.get(cacheKey)
  }

  useEffect(() => {
    if (isNil(cached) || isNil(versionId)) {
      return
    }

    if (isKeepPrevious !== true) {
      useBlurPreviewStore.getState().resetTarget()
    }

    if (isPublish !== false) {
      useBlurPreviewStore.getState().show({
        recordId,
        versionId,
        image: cached.image,
        band: cached.band,
      })
    }
  }, [cached, recordId, versionId, isKeepPrevious, isPublish])

  useEffect(() => {
    generation.current += 1

    if (!canPreview || isNil(versionId)) {
      if (isKeepPrevious !== true) {
        useBlurPreviewStore.getState().resetTarget()
      }

      return
    }

    const effectCacheKey = blurPreviewCacheKey({ recordId, versionId, strength, focus, maxSide })

    if (previewCache.has(effectCacheKey)) {
      // A cached preview is published by the effect above. Clearing here would
      // drop it, including the focus band.
      return
    }

    if (isKeepPrevious !== true) {
      // The viewer drops the shown preview before the next one loads.
      useBlurPreviewStore.getState().resetTarget()
    }

    return schedulePreview({
      recordId,
      versionId,
      strength,
      focus,
      maxSide,
      isKeepPrevious: isKeepPrevious === true,
      isPublish: isPublish !== false,
      generation,
      setState,
    })
  }, [canPreview, recordId, versionId, strength, focus, maxSide, isKeepPrevious, isPublish])

  if (!canPreview) {
    return EMPTY_PREVIEW
  }

  if (!isNil(cached)) {
    return { image: cached.image, isRunning: false, error: null }
  }

  return state
}
