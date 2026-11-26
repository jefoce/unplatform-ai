'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/edits/tool-availability'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { type HistoryItem, isImageItem, recordCoverVersion } from '@/lib/feed/output-items'

import { openCleanUpEditor } from './mask/mask-editor-store'
import { openMaskEditorForImage } from './mask/open-mask-editor-for-image'
import { useToolPanelRequestStore } from './tool-panel-request'
import { TOOLS_MENU, type ToolsMode } from './tools-pill-panel'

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
    useHistoryVersionStore.getState().takeToolsRun(item.recordId)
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
      openMaskEditorForImage(item)
    }
  }

  const handleSelectCleanUp = () => {
    if (!isImageItem(item)) {
      return
    }

    handleClose()
    openCleanUpEditor(item, recordCoverVersion(item))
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
