import type { ToolKind } from '@/core/tools/tool-kind'
import { requestUseMask } from '@/features/shared/mask-request-store'
import { type HistoryItem, isImageItem, isVideoItem } from '@/lib/feed/history-item'

import { openGradeForItem } from './grade/grade-editor-store'
import { openCleanUpEditor } from './mask/mask-editor-store'
import { openToolPanel } from './open-tool-panel'

interface OpenToolForItemParams {
  item: HistoryItem
  versionId: string | null
  tool: ToolKind
}

/**
 * Opens the editor or panel a tool needs on one history item.
 * Mask, clean up and grade have an editor, every other tool opens its panel.
 */
export function openToolForItem(params: OpenToolForItemParams): void {
  const { item, versionId, tool } = params

  if (tool === 'mask' && isImageItem(item)) {
    requestUseMask({ item, versionId })

    return
  }

  if (tool === 'grade') {
    openGradeForItem(item, versionId)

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
