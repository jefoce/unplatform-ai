'use client'

import { useCallback } from 'react'
import { isNil } from 'lodash-es'

import { ToolBarInput } from '@/features/image-generator/ToolBarInput'
import { useToolInputDisplay } from '@/features/image-generator/use-tool-input-display'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'

import type { VideoToolBar } from './use-video-tool-bar'
import { useVideoToolModeStore } from './video-tool-mode-store'

interface VideoToolModeProps {
  tool: VideoToolBar
}

/**
 * Input slot tool mode shows in the video panel, where references sit.
 */
export function VideoToolMode(props: VideoToolModeProps) {
  const { tool } = props

  const setInput = useVideoToolModeStore((state) => {
    return state.setInput
  })

  const display = useToolInputDisplay(tool.input)

  const handleSlotRef = useCallback((element: HTMLDivElement | null) => {
    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('references', element)
  }, [])

  if (isNil(tool.toolKind)) {
    return null
  }

  const handleClear = (): void => {
    setInput(null)
  }

  return (
    <div ref={handleSlotRef} className="mb-4">
      <ToolBarInput
        toolKind={tool.toolKind}
        input={tool.input}
        display={display}
        mediaKind="video"
        anchorKey="references"
        onPick={setInput}
        onClear={handleClear}
      />
    </div>
  )
}
