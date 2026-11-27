'use client'

import { isNil } from 'lodash-es'

import { GenerateImagePromptBar } from './GenerateImagePromptBar'
import { useToolModeStore } from './tool-mode-store'
import { ToolImagePromptBar } from './ToolImagePromptBar'

interface ImagePromptBarProps {
  activeCount: number
}

/**
 * Floating bottom-center prompt bar for the image workspace.
 */
export function ImagePromptBar(props: ImagePromptBarProps) {
  const toolKind = useToolModeStore((state) => {
    return state.toolKind
  })

  if (!isNil(toolKind)) {
    return <ToolImagePromptBar toolKind={toolKind} />
  }

  return <GenerateImagePromptBar activeCount={props.activeCount} />
}
