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
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  strength: number
  focus: number | null
  maxSide?: number
}

/**
 * One resolved preview per source version and render size.
 */
function sourceKeyOf(params: BlurPreviewCacheKeyParams): string {
  if (!isNil(params.uploadId)) {
    return `upload:${params.uploadId}`
  }

  return `${params.recordId ?? ''}:${params.versionId ?? 'cover'}`
}

export function blurPreviewCacheKey(params: BlurPreviewCacheKeyParams): string {
  const { strength, focus } = params
  const maxSide = params.maxSide ?? BLUR_PREVIEW_MAX_SIDE_PX
  let focusKey = 'auto'

  if (!isNil(focus)) {
    focusKey = String(focus)
  }

  return `${sourceKeyOf(params)}:${String(strength)}:${focusKey}:${String(maxSide)}`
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
  recordId: string | null
  uploadId: string | null
  versionId: string | null
  strength: number
  focus: number | null
  maxSide: number
}

export function previewRequestOf(params: PreviewRequestParams): BlurPreviewRequest {
  const { recordId, uploadId, versionId, strength, focus, maxSide } = params

  const request: BlurPreviewRequest = {
    strength,
    maxSide,
  }

  if (isNil(uploadId)) {
    if (isNil(recordId)) {
      throw new Error('Blur preview needs a record or an upload')
    }

    request.recordId = recordId
    request.versionId = versionId
  } else {
    request.uploadId = uploadId
  }

  if (!isNil(focus)) {
    request.focus = focus
  }

  return request
}
