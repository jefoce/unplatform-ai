'use client'

import { openCleanUpEditor } from '@/features/tools/mask/mask-editor-store'
import type { ImageGridItem } from '@/lib/feed/output-items'

interface OpenToolCleanUpParams {
  item: ImageGridItem
  versionId: string | null
}

/**
 * Opens the clean up editor on a tool-mode input. Tool runs create a new item,
 * so the editor applies to the same source version rather than the card cover.
 */
export function openToolCleanUp(params: OpenToolCleanUpParams): void {
  const { item, versionId } = params

  openCleanUpEditor(item, versionId)
}
