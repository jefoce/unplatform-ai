'use client'

import type { ImageGridItem } from '@/lib/feed/history-item'

import { openUseMask } from './open-use-mask'

/**
 * Opens the mask editor on a tool-mode input and makes it the prompt box primary.
 */
export function openToolMask(item: ImageGridItem, versionId: string | null): void {
  void openUseMask({ item, versionId })
}
