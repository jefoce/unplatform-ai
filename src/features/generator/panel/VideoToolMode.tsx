'use client'

import { isNil } from 'lodash-es'

import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { ToolRunButton } from '@/features/generator/generate/ToolRunButton'
import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { useGeneratorStore } from '@/features/generator/store/store'
import { toolProgressLabel } from '@/features/image-generator/tool-progress-label'
import { ToolBarInput } from '@/features/image-generator/ToolBarInput'
import { useToolInputDisplay } from '@/features/image-generator/use-tool-input-display'
import { Chip } from '@/ui/Chip'

import { useVideoToolBar } from './use-video-tool-bar'
import { useVideoToolModeStore } from './video-tool-mode-store'

/**
 * Tool mode in the video panel. One video input, one run, no prompt.
 */
export function VideoToolMode() {
  const tool = useVideoToolBar()

  const presetId = useGeneratorStore((state) => {
    return state.presetId
  })

  const setPreset = useGeneratorStore((state) => {
    return state.setPreset
  })

  const exit = useVideoToolModeStore((state) => {
    return state.exit
  })

  const enter = useVideoToolModeStore((state) => {
    return state.enter
  })

  const setInput = useVideoToolModeStore((state) => {
    return state.setInput
  })

  const display = useToolInputDisplay(tool.input)

  if (isNil(tool.toolKind)) {
    return null
  }

  const entry = TOOL_CATALOG[tool.toolKind]

  const handleSelectPreset = (id: string): void => {
    exit()
    setPreset(id)
  }

  const handleClear = (): void => {
    setInput(null)
  }

  return (
    <div className="flex flex-col gap-3 px-3 pt-3" data-video-tool-mode>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{entry.label}</span>
        <Chip size="sm" onClick={exit}>
          Close
        </Chip>
      </div>
      <ToolBarInput
        toolKind={tool.toolKind}
        input={tool.input}
        display={display}
        mediaKind="video"
        anchorKey="generator"
        onPick={setInput}
        onClear={handleClear}
      />
      <ModelPicker
        variant="panel"
        kind="video"
        activeTool={tool.toolKind}
        selectedId={presetId}
        onSelect={handleSelectPreset}
        onSelectTool={enter}
      />
      <ToolRunButton
        toolKind={tool.toolKind}
        recordId={tool.input?.recordId ?? null}
        label={entry.verb}
        progressLabel={toolProgressLabel(tool.toolKind)}
        isDisabled={tool.isDisabled}
        onRun={tool.run}
      />
    </div>
  )
}
