'use client'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolInputUpload } from '@/features/media-picker/tool-input/tool-input-display-types'
import {
  openToolCleanUpEditor,
  openToolCleanUpUploadEditor,
} from '@/features/tools/mask/mask-editor-store'
import type { ImageGridItem } from '@/lib/feed/output-items'

interface OpenToolCleanUpParams {
  item: ImageGridItem
  versionId: string | null
  source: ToolAvailabilityEntry | null
}

/**
 * Opens the clean up editor on a tool-mode input. Tool runs create a new item,
 * so the editor reports the new-item destination to the run.
 */
export function openToolCleanUp(params: OpenToolCleanUpParams): void {
  const { item, versionId, source } = params

  openToolCleanUpEditor({ item, versionId, source })
}

interface OpenToolCleanUpUploadParams {
  upload: ToolInputUpload
  source: ToolAvailabilityEntry | null
}

/**
 * Opens the clean up editor on an upload for a tool-mode run.
 */
export function openToolCleanUpUpload(params: OpenToolCleanUpUploadParams): void {
  const { upload, source } = params

  openToolCleanUpUploadEditor({ upload, source })
}
