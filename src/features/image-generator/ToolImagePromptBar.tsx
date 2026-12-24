'use client'

import { type RefObject, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useToolRunState } from '@/features/generator/generate/use-tool-run-state'
import { registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import type { ToolInputDisplay } from '@/features/media-picker/tool-input/tool-input-display-types'
import { ToolBarInput } from '@/features/media-picker/tool-input/ToolBarInput'
import { useToolInputDisplay } from '@/features/media-picker/tool-input/use-tool-input-display'
import { GenerateButton } from '@/features/shared/GenerateButton'
import { ToolDownloadSection } from '@/features/tools/ToolDownloadSection'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/history-item'

import { LiquidGenerate } from './LiquidGenerate'
import { openToolMask } from './open-tool-mask'
import { ToolBarControls } from './ToolBarControls'
import { type ToolBarState, useToolBar } from './use-tool-bar'
import { type ToolBarCleanUp, useToolBarCleanUp } from './use-tool-bar-clean-up'

interface ToolImagePromptBarProps {
  toolKind: ToolKind
}

function inputReason(isMissing: boolean): string | undefined {
  if (isMissing) {
    return 'Add an input to run this tool'
  }

  return undefined
}

function inputSize(display: ToolInputDisplay): PixelSize | null {
  const { imageItem, upload } = display

  if (!isNil(imageItem) && !isNil(imageItem.width) && !isNil(imageItem.height)) {
    return { width: imageItem.width, height: imageItem.height }
  }

  if (!isNil(upload)) {
    return { width: upload.width, height: upload.height }
  }

  return null
}

function inputHasAlpha(display: ToolInputDisplay): boolean {
  if (!isNil(display.imageItem)) {
    return display.imageItem.hasAlpha
  }

  if (!isNil(display.upload)) {
    return display.upload.hasAlpha
  }

  return false
}

interface GenerateBlockedParams {
  isDisabled: boolean
  isCleanUpReady: boolean
  isMaskReady: boolean
}

function isGenerateBlocked(params: GenerateBlockedParams): boolean {
  const { isDisabled, isCleanUpReady, isMaskReady } = params

  return isDisabled && !isCleanUpReady && !isMaskReady
}

function sourcePriceUsd(tool: ToolBarState): number | null {
  if (isNil(tool.source)) {
    return null
  }

  return tool.source.priceUsd
}

interface RunToolParams {
  tool: ToolBarState
  isMaskReady: boolean
  editorItem: ImageGridItem | null
}

function runTool(params: RunToolParams): void {
  const { tool, isMaskReady, editorItem } = params

  if (isMaskReady && !isNil(editorItem)) {
    openToolMask(editorItem, tool.input?.versionId ?? null)

    return
  }

  tool.run()
}

interface RunPromptBarParams extends RunToolParams {
  toolKind: ToolKind
  cleanUp: ToolBarCleanUp
}

function runPromptBar(params: RunPromptBarParams): void {
  const { toolKind, cleanUp } = params

  if (toolKind === 'clean_up') {
    cleanUp.handleRun()

    return
  }

  runTool(params)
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

const BODY_CLASSES = '@container relative isolate flex flex-col gap-3 concentric glass-control p-3'

// The outline runs straight from the field into the button there, so the field must not round off.
const FIELD_CORNER_CLASSES = '[&_[data-tool-bar-input]]:rounded-br-none'

/**
 * Prompt bar in tool mode. One input, one run, no prompt.
 */
export function ToolImagePromptBar(props: ToolImagePromptBarProps) {
  const { toolKind } = props
  const barRef = useRef<HTMLDivElement>(null)
  const tool = useToolBar()
  const display = useToolInputDisplay(tool.input)
  const download = useToolModelDownload()
  const cleanUp = useToolBarCleanUp({ tool, display, download })

  usePickerAnchor(barRef)

  const isCleanUpReady = toolKind === 'clean_up' && cleanUp.isReady
  const isMaskReady = toolKind === 'mask' && !isNil(display.imageItem)

  const run = useToolRunState({
    toolKind,
    recordId: tool.input?.recordId ?? null,
    label: TOOL_CATALOG[toolKind].verb,
  })

  const handleRun = (): void => {
    runPromptBar({ toolKind, cleanUp, tool, isMaskReady, editorItem: display.imageItem })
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
          <div className={cn(BODY_CLASSES, FIELD_CORNER_CLASSES)} data-landmark="prompt-bar-body">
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
                sourceSize={inputSize(display)}
                input={tool.input}
                hasAlpha={inputHasAlpha(display)}
                download={download}
                errorMessage={run.message}
              />

              <GenerateButton
                variant="compact"
                demo={{ kind: 'image', tool: true }}
                onGenerate={handleRun}
                isGenerating={false}
                isPriceLoading={false}
                disabled={isGenerateBlocked({
                  isDisabled: tool.isDisabled,
                  isCleanUpReady,
                  isMaskReady,
                })}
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
