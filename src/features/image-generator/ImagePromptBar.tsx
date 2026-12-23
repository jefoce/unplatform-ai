'use client'

import { isNil } from 'lodash-es'

import { useToolModeStore } from '@/features/shared/tool-mode-store'

import { GenerateImagePromptBar } from './GenerateImagePromptBar'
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
