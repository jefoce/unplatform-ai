'use client'

import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { openToolCleanUp } from '@/features/generator/generate/open-tool-clean-up'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { ToolBarInput } from '@/features/media-picker/tool-input/ToolBarInput'
import { useToolInputDisplay } from '@/features/media-picker/tool-input/use-tool-input-display'
import { GenerateButton } from '@/features/shared/GenerateButton'
import { ToolDownloadSection } from '@/features/tools/tool-download-section'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { LiquidGenerate } from './LiquidGenerate'
import { openToolMask } from './open-tool-mask'
import { ToolBarControls } from './ToolBarControls'
import { type ToolBarState, useToolBar } from './use-tool-bar'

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

function sourcePriceUsd(tool: ToolBarState): number | null {
  if (isNil(tool.source)) {
    return null
  }

  return tool.source.priceUsd
}

interface RunToolParams {
  tool: ToolBarState
  isCleanUpReady: boolean
  isMaskReady: boolean
  editorItem: ImageGridItem | null
}

function runTool(params: RunToolParams): void {
  const { tool, isCleanUpReady, isMaskReady, editorItem } = params

  if (isCleanUpReady && !isNil(editorItem)) {
    openToolCleanUp({
      item: editorItem,
      versionId: tool.input?.versionId ?? null,
      source: tool.source,
    })

    return
  }

  if (isMaskReady && !isNil(editorItem)) {
    openToolMask(editorItem, tool.input?.versionId ?? null)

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
  const download = useToolModelDownload()

  usePickerAnchor(barRef)

  const isCleanUpReady = toolKind === 'clean_up' && !isNil(display.imageItem)
  const isMaskReady = toolKind === 'mask' && !isNil(display.imageItem)

  const run = useToolRunState({
    toolKind,
    recordId: tool.input?.recordId ?? null,
    label: TOOL_CATALOG[toolKind].verb,
  })

  const handleRun = (): void => {
    runTool({ tool, isCleanUpReady, isMaskReady, editorItem: display.imageItem })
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
          className="rounded-panel glass p-1 shadow-prompt [--inset:0.25rem] [--r-outer:var(--radius-panel)]"
          data-landmark="prompt-bar-surface"
          data-glass-refract
        >
          <div
            className="@container relative isolate flex flex-col gap-3 concentric glass-control p-3"
            data-landmark="prompt-bar-body"
          >
            <LiquidGenerate />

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

            <div className="flex min-w-0 items-end gap-3" data-landmark="prompt-row">
              <ToolBarControls
                toolKind={toolKind}
                sourceSize={imageItemSize(display.imageItem)}
                input={tool.input}
                hasAlpha={display.imageItem?.hasAlpha ?? false}
                download={download}
                errorMessage={run.message}
              />

              <GenerateButton
                variant="compact"
                demo={{ kind: 'image', tool: true }}
                onGenerate={handleRun}
                isGenerating={false}
                isPriceLoading={false}
                disabled={tool.isDisabled && !isCleanUpReady && !isMaskReady}
                error={inputReason(isNil(tool.input))}
                price={sourcePriceUsd(tool)}
              />
            </div>
          </div>
        </div>
      </div>
      <ToolDownloadSection title="Download tool model?" download={download} />
    </div>
  )
}
