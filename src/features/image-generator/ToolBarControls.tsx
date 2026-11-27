'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'

import { TOOL_CATALOG, type ToolCatalogEntry } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'
import { ModelPicker } from '@/features/generator/model/ModelPicker'

import { imagePickerModels } from './image-picker-models'
import { useImageGeneratorStore } from './store'
import { useToolModeStore } from './tool-mode-store'

interface ToolBarControlsProps {
  toolKind: ToolKind
}

/**
 * Tool mode controls row: the tool name plus the model picker.
 * Picking a model leaves tool mode, so the prompt field comes back.
 */
export function ToolBarControls(props: ToolBarControlsProps) {
  const { toolKind } = props

  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const setPreset = useImageGeneratorStore((state) => {
    return state.setPreset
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

  const catalog: ToolCatalogEntry = TOOL_CATALOG[toolKind]

  const handleSelectPreset = (id: string): void => {
    exit()
    setPreset(id)
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3" data-landmark="tool-bar-controls">
      <div className="flex items-center gap-2 text-sm font-medium" data-tool-bar-title>
        {!isNil(catalog.icon) && <span aria-hidden>{catalog.icon}</span>}
        {catalog.label}
      </div>

      <div className="flex min-w-0 items-center gap-1 overflow-x-auto" data-image-controls>
        <ModelPicker
          variant="bar"
          kind="image"
          models={models}
          selectedId={presetId}
          onSelect={handleSelectPreset}
          onSelectTool={enter}
        />
      </div>
    </div>
  )
}
