'use client'

import { openToolCleanUpEditor } from '@/features/tools/mask/mask-editor-store'
import type { ImageGridItem } from '@/lib/feed/output-items'

interface OpenToolCleanUpParams {
  item: ImageGridItem
  versionId: string | null
}

/**
 * Opens the clean up editor on a tool-mode input. Tool runs create a new item,
 * so the editor reports the new-item destination to the run.
 */
export function openToolCleanUp(params: OpenToolCleanUpParams): void {
  const { item, versionId } = params

  openToolCleanUpEditor(item, versionId)
}
