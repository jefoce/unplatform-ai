'use client'

import type { BlurPreviewRequest, BlurPreviewResponse } from '@/core/tools/blur-background'

import { type CachedPreview, rememberPreview } from './blur-preview-cache'
import { useBlurPreviewStore } from './blur-preview-store'

export interface PreviewSnapshot {
  image: string
  depth: string | null
  focusDepth: number | null
}

interface CommitPreviewParams {
  request: BlurPreviewRequest
  result: BlurPreviewResponse | CachedPreview
  cacheKey: string
  isPublish: boolean
  onDone: (snapshot: PreviewSnapshot) => void
}

/**
 * Stores one preview, updates the hook state and paints the viewer stage.
 */
export function commitPreview(params: CommitPreviewParams): void {
  const { request, result, cacheKey, isPublish, onDone } = params

  const snapshot: PreviewSnapshot = {
    image: result.image,
    depth: result.depth ?? null,
    focusDepth: result.focusDepth ?? null,
  }

  const band = result.band ?? null

  rememberPreview(cacheKey, { ...snapshot, band })
  onDone(snapshot)

  if (!isPublish) {
    return
  }

  useBlurPreviewStore.getState().show({
    recordId: request.recordId ?? null,
    versionId: request.versionId ?? null,
    band,
    ...snapshot,
  })
}
