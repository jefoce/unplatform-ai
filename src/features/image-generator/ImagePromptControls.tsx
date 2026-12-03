'use client'

import { type ReactNode, useMemo } from 'react'

import type { ImagePreset } from '@/core/presets/image/types'
import type { ValidationIssue } from '@/core/validation/common'
import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { ClearDraftButton } from '@/features/generator/prompt/ClearDraftButton'
import {
  IMAGE_PROMPT_PLACEHOLDER,
  PromptField,
} from '@/features/generator/prompt/PromptField'
import { PromptWarnings } from '@/features/generator/prompt/PromptWarnings'

import { imagePickerModels } from './image-picker-models'
import { ImageCountStepper } from './ImageCountStepper'
import { ImagePromptAddButtons } from './ImagePromptAddButtons'
import { LiquidGenerate } from './LiquidGenerate'
import { ImageOptionsRow } from './options/ImageOptionsRow'
import { useImageGeneratorStore } from './store'
import { useToolModeStore } from './tool-mode-store'
import { useClearImageDraft } from './use-clear-image-draft'

interface ImagePromptControlsProps {
  preset: ImagePreset
  onSubmit: () => void
  warnings: ValidationIssue[]
  generate: ReactNode
  liquidEnabled?: boolean
}

const CONTROLS_CLASSES = 'flex min-w-0 flex-1 items-center gap-1 overflow-x-auto'

/**
 * Prompt field and scrolling settings row beside the generate button.
 */
export function ImagePromptControls(props: ImagePromptControlsProps) {
  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const count = useImageGeneratorStore((state) => {
    return state.count
  })

  const prompt = useImageGeneratorStore((state) => {
    return state.prompt
  })

  const references = useImageGeneratorStore((state) => {
    return state.references
  })

  const uploadsById = useImageGeneratorStore((state) => {
    return state.uploadsById
  })

  const setPreset = useImageGeneratorStore((state) => {
    return state.setPreset
  })

  const setCount = useImageGeneratorStore((state) => {
    return state.setCount
  })

  const setPrompt = useImageGeneratorStore((state) => {
    return state.setPrompt
  })

  const enterTool = useToolModeStore((state) => {
    return state.enter
  })

  const mentions = useMemo(() => {
    return { references, uploadsById }
  }, [references, uploadsById])

  const models = useMemo(() => {
    return imagePickerModels()
  }, [])

  const clear = useClearImageDraft()

  return (
    <div className="relative isolate flex min-w-0 flex-1 flex-col" data-landmark="prompt-controls">
      <LiquidGenerate isEnabled={props.liquidEnabled === true} />
      <div
        data-image-prompt-input
        className="relative concentric glass-control px-3 py-1 [--concentric-min:0px] [--glass-control-rim:0_0_transparent] [--inset:1rem]"
        data-landmark="prompt-input"
      >
        <PromptField
          value={prompt}
          onChange={setPrompt}
          onSubmit={props.onSubmit}
          placeholder={IMAGE_PROMPT_PLACEHOLDER}
          editorClassName="block max-h-[20dvh] min-h-12 w-full overflow-y-auto py-2 text-sm/5 wrap-break-word whitespace-pre-wrap outline-none"
          isInline
          isReferences
          mentions={mentions}
        />
        <PromptWarnings
          warnings={props.warnings}
          size="sm"
          className="pointer-events-auto absolute right-1 bottom-1 z-10 max-w-[70%]"
        />
      </div>

      <div className="mt-3 flex min-w-0 items-center gap-2" data-landmark="prompt-row">
        <div data-image-controls className={CONTROLS_CLASSES} data-landmark="image-controls">
          <ImagePromptAddButtons preset={props.preset} />

          <ClearDraftButton variant="bar" isDisabled={clear.isDisabled} onClear={clear.clear} />

          <span aria-hidden className="h-4 w-px shrink-0 bg-divider" />

          <ModelPicker
            variant="bar"
            kind="image"
            models={models}
            selectedId={presetId}
            onSelect={setPreset}
            onSelectTool={enterTool}
          />
          <ImageOptionsRow preset={props.preset} />
          <ImageCountStepper count={count} onChange={setCount} />
        </div>

        {props.generate}
      </div>
    </div>
  )
}
