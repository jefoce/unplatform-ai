'use client'

import { isNil } from 'lodash-es'

import { GenerateImagePromptBar } from './GenerateImagePromptBar'
import { useImageToolModeStore } from './image-tool-mode-store'
import { ToolImagePromptBar } from './ToolImagePromptBar'

interface ImagePromptBarProps {
  activeCount: number
}

/**
 * Floating bottom-center prompt bar for the image workspace.
 */
export function ImagePromptBar(props: ImagePromptBarProps) {
  const toolKind = useImageToolModeStore((state) => {
    return state.toolKind
  })

  if (!isNil(toolKind)) {
    return <ToolImagePromptBar toolKind={toolKind} />
  }

  return <GenerateImagePromptBar activeCount={props.activeCount} />
}
