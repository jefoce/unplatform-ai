'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { openToolCleanUp } from '@/features/generator/generate/open-tool-clean-up'
import { ToolRunButton } from '@/features/generator/generate/ToolRunButton'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'

import { toolProgressLabel } from './tool-progress-label'
import { ToolBarControls } from './ToolBarControls'
import { ToolBarInput } from './ToolBarInput'
import { useToolBar } from './use-tool-bar'
import { useToolInputDisplay } from './use-tool-input-display'

interface ToolImagePromptBarProps {
  toolKind: ToolKind
}

/**
 * Prompt bar in tool mode. One input, one run, no prompt.
 */
export function ToolImagePromptBar(props: ToolImagePromptBarProps) {
  const { toolKind } = props
  const barRef = useRef<HTMLDivElement>(null)
  const tool = useToolBar()
  const display = useToolInputDisplay(tool.input)

  useEffect(() => {
    const element = barRef.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('image-prompt', element)
  }, [])

  const handleClearInput = (): void => {
    tool.setInput(null)
  }

  const cleanUpItem = display.imageItem
  const isCleanUpReady = toolKind === 'clean_up' && !isNil(cleanUpItem)
  const isDisabled = tool.isDisabled && !isCleanUpReady

  const handleRun = (): void => {
    if (isCleanUpReady) {
      openToolCleanUp({ item: cleanUpItem, versionId: tool.input?.versionId ?? null })

      return
    }

    tool.run()
  }

  return (
    <div
      data-image-prompt-bar
      data-tool-mode={toolKind}
      data-landmark="image-prompt-bar"
      className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      <div ref={barRef} className="w-full max-w-220" data-landmark="prompt-bar-shell">
        <div
          className="rounded-panel glass p-1 shadow-[0_32px_24px_rgba(0,0,0,0.15)]"
          data-landmark="prompt-bar-surface"
        >
          <div
            className="flex flex-col gap-3 rounded-2xl glass-control p-3"
            data-landmark="prompt-bar-body"
          >
            <ToolBarInput
              toolKind={toolKind}
              input={tool.input}
              display={display}
              onPick={tool.setInput}
              onClear={handleClearInput}
            />

            <div className="flex min-w-0 items-end gap-3" data-landmark="prompt-row">
              <ToolBarControls toolKind={toolKind} />

              <ToolRunButton
                toolKind={toolKind}
                recordId={tool.input?.recordId ?? null}
                label={TOOL_CATALOG[toolKind].verb}
                progressLabel={toolProgressLabel(toolKind)}
                isDisabled={isDisabled}
                onRun={handleRun}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
