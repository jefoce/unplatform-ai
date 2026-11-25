'use client'

import { useMemo } from 'react'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordCoverVersion } from '@/lib/feed/output-items'

import { toolAvailabilityOf } from './tool-availability-view'
import type { ToolsPillPanelProps } from './tools-pill-panel'
import { useEditAvailabilityStack } from './use-edit-availability-stack'
import { useToolMode } from './use-tool-mode'

interface UseToolsPillStateParams {
  item: HistoryItem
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

  // The first render consumes the request so a later reopen has no target.
  const toolsRun = useMemo(() => {
    return useHistoryVersionStore.getState().takeToolsRun(item.recordId)
  }, [item.recordId])

  const targetVersionId = toolsRun?.versionId ?? recordCoverVersion(item)
  const toolMode = useToolMode({ item })
  const stack = useEditAvailabilityStack({ recordId: item.recordId, isOpen: toolMode.isOpen })
  const isVideo = isVideoItem(item)

  const availability = useMemo(() => {
    return toolAvailabilityOf({ stack, versionId: targetVersionId, isVideo })
  }, [stack, targetVersionId, isVideo])

  const panelProps: ToolsPillPanelProps = {
    item,
    mode: toolMode.mode,
    availability,
    versionId: targetVersionId,
    onSelectTool: toolMode.onSelectTool,
    onClose: toolMode.onClose,
  }

  return {
    isOpen: toolMode.isOpen,
    onOpenChange: toolMode.onOpenChange,
    panelProps,
  }
}
