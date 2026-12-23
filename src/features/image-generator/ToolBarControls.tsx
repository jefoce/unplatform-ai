'use client'

import { useMemo } from 'react'

import type { PixelSize } from '@/core/media/geometry'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { ToolBarOptions } from '@/features/generator/generate/ToolBarOptions'
import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { useToolModeStore } from '@/features/shared/tool-mode-store'
import { ToolRunFailure } from '@/features/shared/ToolRunFailure'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

import { imagePickerModels } from './image-picker-models'
import { useImageGeneratorStore } from './store'
import { useImagePickerDraft } from './use-image-picker-draft'

interface ToolBarControlsProps {
  toolKind: ToolKind
  sourceSize: PixelSize | null
  input: ToolModeInput | null
  hasAlpha: boolean
  download: ToolModelDownload
  errorMessage: string | null
}

/**
 * Tool mode controls row: the tool chip and its parameter chips.
 * Picking a model leaves tool mode, so the prompt field comes back.
 */
export function ToolBarControls(props: ToolBarControlsProps) {
  const { toolKind } = props

  const pickerDraft = useImagePickerDraft()

  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const setPreset = useImageGeneratorStore((state) => {
    return state.setPreset
  })

  const inputs = useToolModeStore((state) => {
    return state.inputs
  })

  const source = useToolModeStore((state) => {
    return state.source
  })

  const setInputs = useToolModeStore((state) => {
    return state.setInputs
  })

  const setSource = useToolModeStore((state) => {
    return state.setSource
  })

  const exit = useToolModeStore((state) => {
    return state.exit
  })

  const enter = useToolModeStore((state) => {
    return state.enter
  })

  const models = useMemo(() => {
    return imagePickerModels()
  }, [])

  const handleSelectPreset = (id: string): void => {
    exit()
    setPreset(id)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2" data-landmark="tool-bar-controls">
      <div className="flex min-w-0 flex-wrap items-center gap-1" data-image-controls>
        <ModelPicker
          variant="bar"
          kind="image"
          draft={pickerDraft}
          models={models}
          selectedId={presetId}
          activeTool={toolKind}
          onSelect={handleSelectPreset}
          onSelectTool={enter}
        />
        <ToolBarOptions
          toolKind={toolKind}
          inputs={inputs}
          source={source}
          sourceSize={props.sourceSize}
          input={props.input}
          hasAlpha={props.hasAlpha}
          download={props.download}
          onInputsChange={setInputs}
          onSourceChange={setSource}
        />
        <ToolRunFailure message={props.errorMessage} className="ml-auto shrink-0" />
      </div>
    </div>
  )
}
