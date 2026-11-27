import { type ToolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { openCleanUpEditor } from '@/features/tools/mask/mask-editor-store'
import { openMaskEditorForImage } from '@/features/tools/mask/open-mask-editor-for-image'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { toolAvailabilityOf } from '@/features/tools/tool-availability-view'
import { type HistoryItem, isImageItem, isVideoItem } from '@/lib/feed/output-items'

import { useEditStack } from '../details/use-edit-stack'

type MenuVariant = 'overlay' | 'panel'

interface MenuTools {
  availability: ToolAvailability
  onTool: (tool: ToolKind) => void
}

interface MenuVersionIdParams {
  variant: MenuVariant
  viewedId: string | null
  coverId: string | null
}

interface UseMenuToolsParams {
  item: HistoryItem
  variant: MenuVariant
  isOpen: boolean
}

function menuVersionId(params: MenuVersionIdParams): string | null {
  const { variant, viewedId, coverId } = params

  if (variant === 'panel') {
    return viewedId ?? coverId
  }

  return coverId
}

/**
 * Tool state and the open call for the menu version.
 * The stack is only fetched once the menu opens on a card.
 */
export function useMenuTools(params: UseMenuToolsParams): MenuTools {
  const { item, variant, isOpen } = params

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const shouldLoadStack = variant === 'panel' || isOpen

  const { stack } = useEditStack(item.recordId, shouldLoadStack)

  // No stack means no version id yet. The run seeds the root from the first output.
  const coverId = stack?.coverId ?? item.source.edits?.coverId ?? null
  const viewedId = viewedVersionIdOf(item.recordId, viewed)
  const versionId = menuVersionId({ variant, viewedId, coverId })
  const availability = toolAvailabilityOf({ stack, versionId, isVideo: isVideoItem(item) })

  const handleTool = (tool: ToolKind) => {
    if (tool === 'mask' && isImageItem(item)) {
      openMaskEditorForImage(item)

      return
    }

    if (tool === 'clean_up' && !isVideoItem(item)) {
      openCleanUpEditor(item)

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

  return { availability, onTool: handleTool }
}
