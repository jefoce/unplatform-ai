'use client'

import { prepareMaskMode } from '@/features/image-generator/prepare-mask-mode'
import { openMaskEditorForImage } from '@/features/tools/mask/open-mask-editor-for-image'
import type { ImageGridItem } from '@/lib/feed/output-items'

export interface OpenUseMaskParams {
  item: ImageGridItem
  versionId: string | null
}

/**
 * Switches the bar to mask mode after its warning, then opens the mask editor.
 */
export async function openUseMask(params: OpenUseMaskParams): Promise<void> {
  const { item, versionId } = params
  const isReady = await prepareMaskMode(item.source.input.presetId)

  if (!isReady) {
    return
  }

  openMaskEditorForImage(item, versionId ?? undefined)
}
