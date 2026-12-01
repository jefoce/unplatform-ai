'use client'

import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { GenerateButton } from '@/features/generator/generate/GenerateButton'
import { openToolCleanUp } from '@/features/generator/generate/open-tool-clean-up'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { ToolRunFailure } from '@/features/shared/ToolRunFailure'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { LiquidGenerate } from './LiquidGenerate'
import { ToolBarControls } from './ToolBarControls'
import { ToolBarInput } from './ToolBarInput'
import { type ToolBarState, useToolBar } from './use-tool-bar'
import { useToolInputDisplay } from './use-tool-input-display'

interface ToolImagePromptBarProps {
  toolKind: ToolKind
}

function inputReason(isMissing: boolean): string | undefined {
  if (isMissing) {
    return 'Add an input to run this tool'
  }

  return undefined
}

function imageItemSize(item: ImageGridItem | null): PixelSize | null {
  if (isNil(item) || isNil(item.width) || isNil(item.height)) {
    return null
  }

  return { width: item.width, height: item.height }
}

interface RunToolParams {
  tool: ToolBarState
  isCleanUpReady: boolean
  cleanUpItem: ImageGridItem | null
}

function runTool(params: RunToolParams): void {
  const { tool, isCleanUpReady, cleanUpItem } = params

  if (isCleanUpReady && !isNil(cleanUpItem)) {
    openToolCleanUp({
      item: cleanUpItem,
      versionId: tool.input?.versionId ?? null,
      source: tool.source,
    })

    return
  }

  tool.run()
}

function usePickerAnchor(barRef: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const element = barRef.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor('image-prompt', element)
  }, [barRef])
}

/**
 * Prompt bar in tool mode. One input, one run, no prompt.
 */
export function ToolImagePromptBar(props: ToolImagePromptBarProps) {
  const { toolKind } = props
  const barRef = useRef<HTMLDivElement>(null)
  const tool = useToolBar()
  const display = useToolInputDisplay(tool.input)

  usePickerAnchor(barRef)

  const isCleanUpReady = toolKind === 'clean_up' && !isNil(display.imageItem)

  const run = useToolRunState({
    toolKind,
    recordId: tool.input?.recordId ?? null,
    label: TOOL_CATALOG[toolKind].verb,
  })

  const handleRun = (): void => {
    runTool({ tool, isCleanUpReady, cleanUpItem: display.imageItem })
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
          className="rounded-panel glass p-1 shadow-[0_32px_24px_rgba(0,0,0,0.15)] [--inset:0.25rem] [--r-outer:var(--radius-panel)]"
          data-landmark="prompt-bar-surface"
        >
          <div
            className="flex flex-col gap-3 concentric glass-control p-3"
            data-landmark="prompt-bar-body"
          >
            <ToolBarInput
              toolKind={toolKind}
              input={tool.input}
              display={display}
              anchorKey="image-prompt"
              placement="top"
              width="anchor"
              onPick={tool.setInput}
              onClear={tool.clearInput}
            />

            <ToolRunFailure message={run.message} />

            <div className="flex min-w-0 items-end gap-3" data-landmark="prompt-row">
              <ToolBarControls toolKind={toolKind} sourceSize={imageItemSize(display.imageItem)} />

              <LiquidGenerate isEnabled={isCleanUpReady || !tool.isDisabled}>
                <GenerateButton
                  variant="compact"
                  demo={{
                    kind: 'image',
                    isLiquid: true,
                    tool: {
                      label: TOOL_CATALOG[toolKind].verb,
                      activityText: run.text,
                      isRunning: run.isRunning,
                      isFailed: run.isFailed,
                      cancel: run.cancel,
                      dismiss: run.dismiss,
                    },
                  }}
                  onGenerate={handleRun}
                  isGenerating={run.isRunning}
                  isPriceLoading={false}
                  disabled={tool.isDisabled && !isCleanUpReady}
                  error={inputReason(isNil(tool.input))}
                  price={null}
                  isPriceVisible={false}
                />
              </LiquidGenerate>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
