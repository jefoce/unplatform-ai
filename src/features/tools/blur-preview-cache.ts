'use client'

import { isNil } from 'lodash-es'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '@/core/constants'
import type { BlurPreviewRequest } from '@/core/tools/blur-background'

const PREVIEW_CACHE_LIMIT = 8

export interface CachedPreview {
  image: string
  band: string | null
  depth: string | null
  focusDepth: number | null
}

const previewCache = new Map<string, CachedPreview>()

interface BlurPreviewCacheKeyParams {
  recordId: string
  versionId: string | null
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

  return `${recordId}:${versionId ?? 'cover'}:${String(strength)}:${focusKey}:${String(maxSide)}`
}

export function clearBlurPreviewCache(): void {
  previewCache.clear()
}

export function readPreview(key: string): CachedPreview | undefined {
  return previewCache.get(key)
}

export function rememberPreview(key: string, preview: CachedPreview): void {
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
  versionId: string | null
  strength: number
  focus: number | null
  maxSide: number
}

export function previewRequestOf(params: PreviewRequestParams): BlurPreviewRequest {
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
