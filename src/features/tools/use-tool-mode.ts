'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/edits/tool-availability'
import { closePreview } from '@/features/preview/preview-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { requestMaskPrimary } from '@/features/shared/mask-primary-request'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { type HistoryItem, isImageItem, recordCoverVersion } from '@/lib/feed/output-items'

import { openCleanUp } from './clean-up/open'
import { openMaskEditor } from './mask/mask-editor-store'
import { useToolPanelRequestStore } from './tool-panel-request'
import { TOOLS_MENU, type ToolsMode } from './tools-pill-panel'

interface UseToolModeParams {
  item: HistoryItem
  onReset: () => void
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
  const { item, onReset } = params
  const [isUserOpen, setIsUserOpen] = useState(false)
  const [userMode, setUserMode] = useState<ToolsMode>(TOOLS_MENU)

  const request = useToolPanelRequestStore((state) => {
    return state.request
  })

  const requestForItem = request?.recordId === item.recordId ? request : null

  const reset = () => {
    useToolPanelRequestStore.getState().take(item.recordId)
    setUserMode(TOOLS_MENU)
    onReset()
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
      requestMaskPrimary(item)
      setWorkspaceTab('image')
      useHistoryViewerStore.getState().close()
      closePreview()
      openMaskEditor(item)
    }
  }

  const handleSelectCleanUp = () => {
    const versionId = recordCoverVersion(item)

    if (isNil(versionId)) {
      return
    }

    handleClose()
    openCleanUp({ recordId: item.recordId, versionId })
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
    onReset()
  }

  return {
    isOpen: isUserOpen || !isNil(requestForItem),
    mode: requestForItem?.tool ?? userMode,
    onOpenChange: handleOpenChange,
    onClose: handleClose,
    onSelectTool: handleSelectTool,
  }
}
