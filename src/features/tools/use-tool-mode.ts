'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/tools/tool-kind'
import { stageVersionIdOf } from '@/features/shared/history-version-store'
import { requestUseMask } from '@/features/shared/mask-request-store'
import { type HistoryItem, isImageItem } from '@/lib/feed/history-item'

import { openGradeForItem } from './grade/grade-editor-store'
import { openCleanUpEditor } from './mask/mask-editor-store'
import { useToolPanelRequestStore } from './tool-panel-request'
import { TOOLS_MENU, type ToolsMode } from './ToolsPillPanel'

interface UseToolModeParams {
  item: HistoryItem
}

export interface ToolModeState {
  isOpen: boolean
  mode: ToolsMode
  onOpenChange: (isOpen: boolean) => void
  onClose: () => void
  onSelectTool: (tool: ToolKind) => void
}

/**
 * Popover state that also follows one-shot panel requests from card menus.
 */
export function useToolMode(params: UseToolModeParams): ToolModeState {
  const { item } = params
  const [isUserOpen, setIsUserOpen] = useState(false)
  const [userMode, setUserMode] = useState<ToolsMode>(TOOLS_MENU)

  const request = useToolPanelRequestStore((state) => {
    return state.request
  })

  const requestForItem = request?.recordId === item.recordId ? request : null

  const reset = () => {
    useToolPanelRequestStore.getState().take(item.recordId)
    setUserMode(TOOLS_MENU)
  }

  const handleOpenChange = (isNextOpen: boolean) => {
    setIsUserOpen(isNextOpen)

    if (!isNextOpen) {
      reset()
    }
  }

  const handleClose = () => {
    setIsUserOpen(false)
    reset()
  }

  const handleSelectMask = () => {
    handleClose()

    if (isImageItem(item)) {
      requestUseMask({ item, versionId: stageVersionIdOf({ item }) })
    }
  }

  const handleSelectCleanUp = () => {
    if (!isImageItem(item)) {
      return
    }

    handleClose()
    openCleanUpEditor(item, stageVersionIdOf({ item }))
  }

  const handleSelectTool = (tool: ToolKind) => {
    if (tool === 'mask') {
      handleSelectMask()

      return
    }

    if (tool === 'clean_up') {
      handleSelectCleanUp()

      return
    }

    if (tool === 'grade') {
      handleClose()
      openGradeForItem(item, stageVersionIdOf({ item }))

      return
    }

    setUserMode(tool)
  }

  return {
    isOpen: isUserOpen || !isNil(requestForItem),
    mode: requestForItem?.tool ?? userMode,
    onOpenChange: handleOpenChange,
    onClose: handleClose,
    onSelectTool: handleSelectTool,
  }
}
