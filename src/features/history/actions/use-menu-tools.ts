import { isNil } from 'lodash-es'

import { type ToolAvailability, type ToolKind } from '@/core/edits/tool-availability'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { openToolPanel } from '@/features/tools/open-tool-panel'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { useEditStack } from '../details/use-edit-stack'
import { toolAvailabilityOf } from './tool-availability-view'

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

  const { stack } = useEditStack(item.recordId, variant === 'panel' || isOpen)
  const coverId = item.source.edits?.coverId ?? null
  const viewedId = viewedVersionIdOf(item.recordId, viewed)
  const versionId = menuVersionId({ variant, viewedId, coverId })
  const availability = toolAvailabilityOf({ stack, versionId, isVideo: isVideoItem(item) })

  const handleTool = (tool: ToolKind) => {
    if (isNil(versionId)) {
      return
    }

    openToolPanel({ recordId: item.recordId, versionId, tool })
  }

  return { availability, onTool: handleTool }
}
