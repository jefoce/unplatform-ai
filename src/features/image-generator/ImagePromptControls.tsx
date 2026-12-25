'use client'

import { type ReactNode, useMemo } from 'react'

import { imageCountMax } from '@/core/presets/image/limits'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ValidationIssue } from '@/core/validation/common'
import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { IMAGE_PROMPT_PLACEHOLDER, PromptField } from '@/features/generator/prompt/PromptField'
import { PromptOverlay } from '@/features/generator/prompt/PromptOverlay'
import { ClearDraftButton } from '@/features/shared/ClearDraftButton'
import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import type { QuotePriceValues } from '@/ui/Price'

import { imagePickerModels } from './image-picker-models'
import { useImageToolModeStore } from './image-tool-mode-store'
import { ImageCountStepper } from './ImageCountStepper'
import { ImagePromptAddButtons } from './ImagePromptAddButtons'
import { LiquidGenerate } from './LiquidGenerate'
import { ImageOptionsRow } from './options/ImageOptionsRow'
import { MaskBlendingSetting } from './options/MaskBlendingSetting'
import { useImageGeneratorStore } from './store'
import { useClearImageDraft } from './use-clear-image-draft'
import { useImagePickerDraft } from './use-image-picker-draft'

interface ImagePromptControlsProps {
  preset: ImagePreset
  onSubmit: () => void
  warnings: ValidationIssue[]
  error: ErrorIndicatorMessage | undefined
  generate: ReactNode
  priceHint: string | null
  quote: QuotePriceValues | null
}

const CONTROLS_CLASSES = 'flex min-w-0 flex-1 items-center gap-1 overflow-x-auto'
const IMAGE_MODELS = imagePickerModels()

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

  const enterTool = useImageToolModeStore((state) => {
    return state.enter
  })

  const mentions = useMemo(() => {
    return { references, uploadsById }
  }, [references, uploadsById])

  const clear = useClearImageDraft()
  const pickerDraft = useImagePickerDraft()

  return (
    <div className="relative isolate flex min-w-0 flex-1 flex-col" data-landmark="prompt-controls">
      <LiquidGenerate />
      <div
        data-image-prompt-input
        className="relative concentric rounded-br-none glass-control px-3 py-1 [--concentric-min:0px] [--glass-control-rim:0_0_transparent] [--inset:1rem]"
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
          isDisabled={props.preset.promptMaxChars === 0}
          mentions={mentions}
        />
        <PromptOverlay warnings={props.warnings} error={props.error} />
      </div>

      <div className="@container mt-3 flex min-w-0 items-center gap-2" data-landmark="prompt-row">
        <div data-image-controls className={CONTROLS_CLASSES} data-landmark="image-controls">
          <ImagePromptAddButtons preset={props.preset} />

          <ClearDraftButton variant="bar" isDisabled={clear.isDisabled} onClear={clear.clear} />

          <span aria-hidden className="h-4 w-px shrink-0 bg-divider" />

          <ModelPicker
            variant="bar"
            kind="image"
            draft={pickerDraft}
            models={IMAGE_MODELS}
            selectedId={presetId}
            onSelect={setPreset}
            onSelectTool={enterTool}
            priceHint={props.priceHint}
            quote={props.quote}
          />
          <ImageOptionsRow preset={props.preset} />
          <MaskBlendingSetting />
          <ImageCountStepper count={count} max={imageCountMax(props.preset)} onChange={setCount} />
        </div>

        {props.generate}
      </div>
    </div>
  )
}
