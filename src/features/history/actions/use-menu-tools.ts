import { isNil } from 'lodash-es'

import { type ToolAvailability } from '@/core/edits/tool-availability'
import { stageVersionIdOf, useHistoryVersionStore } from '@/features/shared/history-version-store'
import { openToolForItem } from '@/features/tools/open-tool-for-item'
import type { PanelKind } from '@/features/tools/panel-kind'
import { toolAvailabilityOf } from '@/features/tools/tool-availability-view'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'

import { useEditStack } from '../details/use-edit-stack'
import { resettableRootId, resetToOriginal } from './reset-original'

type MenuVariant = 'overlay' | 'panel'

interface MenuTools {
  availability: ToolAvailability
  onTool: (tool: PanelKind) => void

  /**
   * Null while the original is on show.
   */
  onResetOriginal: (() => void) | null

  /**
   * Version on show, null before the item has any.
   */
  versionId: string | null
}

interface UseMenuToolsParams {
  item: HistoryItem
  variant: MenuVariant
  isOpen: boolean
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
  const versionId = stageVersionIdOf({ item, viewed, versions: stack?.versions })
  const availability = toolAvailabilityOf({ stack, versionId, isVideo: isVideoItem(item) })

  const handleTool = (tool: PanelKind) => {
    openToolForItem({ item, versionId, tool })
  }

  const handleResetOriginal = () => {
    if (!isNil(stack)) {
      void resetToOriginal({ recordKind: item.recordKind, stack })
    }
  }

  const canReset = !isNil(resettableRootId(stack))
  const onResetOriginal = canReset ? handleResetOriginal : null

  return { availability, onTool: handleTool, onResetOriginal, versionId }
}
