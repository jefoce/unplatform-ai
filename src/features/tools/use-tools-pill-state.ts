'use client'

import { useMemo } from 'react'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import type { ToolPanelLayout } from './panels/types'
import { toolAvailabilityOf } from './tool-availability-view'
import type { ToolsPillPanelProps } from './tools-pill-panel'
import { useEditAvailabilityStack } from './use-edit-availability-stack'
import { toolTargetVersionIdOf, useToolMode } from './use-tool-mode'

interface UseToolsPillStateParams {
  item: HistoryItem
  layout?: ToolPanelLayout
}

export interface ToolsPillState {
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  panelProps: ToolsPillPanelProps
}

/**
 * Popover state and panel props behind the stage Tools pill.
 */
export function useToolsPillState(params: UseToolsPillStateParams): ToolsPillState {
  const { item } = params

  const toolsRun = useHistoryVersionStore((state) => {
    if (state.toolsRun?.recordId !== item.recordId) {
      return null
    }

    return state.toolsRun
  })

  const viewed = useHistoryVersionStore((state) => {
    return state.viewed
  })

  const targetVersionId = toolsRun?.versionId ?? toolTargetVersionIdOf(item, viewed)
  const toolMode = useToolMode({ item })

  const stack = useEditAvailabilityStack({
    recordId: item.recordId,
    isOpen: toolMode.isOpen,
    hasEdits: item.versionCount > 0,
  })

  const isVideo = isVideoItem(item)

  const availability = useMemo(() => {
    return toolAvailabilityOf({ stack, versionId: targetVersionId, isVideo })
  }, [stack, targetVersionId, isVideo])

  const panelProps: ToolsPillPanelProps = {
    item,
    mode: toolMode.mode,
    availability,
    versionId: targetVersionId,
    layout: params.layout,
    onSelectTool: toolMode.onSelectTool,
    onClose: toolMode.onClose,
  }

  return {
    isOpen: toolMode.isOpen,
    onOpenChange: toolMode.onOpenChange,
    panelProps,
  }
}
