import type { ToolKind } from '@/core/tools/tool-kind'
import { type HistoryItem , isImageItem, isVideoItem } from '@/lib/feed/output-items'

import { openCleanUpEditor } from './mask/mask-editor-store'
import { openMaskEditorForImage } from './mask/open-mask-editor-for-image'
import { openToolPanel } from './open-tool-panel'

interface OpenToolForItemParams {
  item: HistoryItem
  versionId: string | null
  tool: ToolKind
}

/**
 * Opens the editor or panel a tool needs on one history item.
 * Mask and clean up paint first, every other tool opens its panel.
 */
export function openToolForItem(params: OpenToolForItemParams): void {
  const { item, versionId, tool } = params

  if (tool === 'mask' && isImageItem(item)) {
    openMaskEditorForImage(item, versionId ?? undefined)

    return
  }

  if (tool === 'clean_up' && !isVideoItem(item)) {
    openCleanUpEditor(item, versionId)

    return
  }

  openToolPanel({
    itemId: item.id,
    kind: item.recordKind,
    recordId: item.recordId,
    versionId,
    tool,
  })
}
