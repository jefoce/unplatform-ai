'use client'

import { openMaskEditorForImage } from '@/features/tools/mask/open-mask-editor-for-image'
import type { ImageGridItem } from '@/lib/feed/output-items'

/**
 * Opens the mask editor on a tool-mode input and makes it the prompt box primary.
 */
export function openToolMask(item: ImageGridItem, versionId: string | null): void {
  openMaskEditorForImage(item, versionId)
}
