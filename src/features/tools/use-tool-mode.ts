'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { useMattingRequestStore } from './matting-action'
import { TOOLS_MATTING, TOOLS_MENU, TOOLS_UPSCALE, type ToolsMode } from './tools-pill-panel'
import { useUpscaleRequestStore } from './upscale-request'

interface RequestedModeParams {
  isUpscaleRequested: boolean
  isMattingRequested: boolean
}

function requestedMode(params: RequestedModeParams): ToolsMode | null {
  const { isUpscaleRequested, isMattingRequested } = params

  if (isUpscaleRequested) {
    return TOOLS_UPSCALE
  }

  if (isMattingRequested) {
    return TOOLS_MATTING
  }

  return null
}

interface UseToolModeParams {
  itemId: string
  firstMatting: ToolAvailabilityEntry | null
  onReset: () => void
}

export interface ToolModeState {
  isOpen: boolean
  mode: ToolsMode
  selectedSource: ToolAvailabilityEntry | null
  onOpenChange: (isOpen: boolean) => void
  onClose: () => void
  onSelectUpscale: () => void
  onSelectMatting: (source: ToolAvailabilityEntry) => void
}

/**
 * Popover state that also follows one-shot requests from card menus.
 */
export function useToolMode(params: UseToolModeParams): ToolModeState {
  const { itemId, firstMatting, onReset } = params
  const [isUserOpen, setIsUserOpen] = useState(false)
  const [userMode, setUserMode] = useState<ToolsMode>(TOOLS_MENU)
  const [mattingSource, setMattingSource] = useState<ToolAvailabilityEntry | null>(null)

  const requestedUpscaleId = useUpscaleRequestStore((state) => {
    return state.outputId
  })

  const requestedMattingId = useMattingRequestStore((state) => {
    return state.outputId
  })

  const isUpscaleRequested = requestedUpscaleId === itemId
  const isMattingRequested = requestedMattingId === itemId && !isNil(firstMatting)
  const requestMode = requestedMode({ isUpscaleRequested, isMattingRequested })
  let selectedSource = mattingSource ?? firstMatting

  if (isMattingRequested) {
    selectedSource = firstMatting
  }

  const clearRequests = () => {
    useUpscaleRequestStore.getState().clear()
    useMattingRequestStore.getState().clear()
  }

  const reset = () => {
    clearRequests()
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

  const handleSelectUpscale = () => {
    setUserMode(TOOLS_UPSCALE)
  }

  const handleSelectMatting = (source: ToolAvailabilityEntry) => {
    setMattingSource(source)
    setUserMode(TOOLS_MATTING)
    onReset()
  }

  return {
    isOpen: isUserOpen || !isNil(requestMode),
    mode: requestMode ?? userMode,
    selectedSource,
    onOpenChange: handleOpenChange,
    onClose: handleClose,
    onSelectUpscale: handleSelectUpscale,
    onSelectMatting: handleSelectMatting,
  }
}
