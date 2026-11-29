'use client'

import { isNil } from 'lodash-es'

import { ModelPicker } from '@/features/generator/model/ModelPicker'
import { useGeneratorStore } from '@/features/generator/store/store'
import { ToolBarInput } from '@/features/image-generator/ToolBarInput'
import { useToolInputDisplay } from '@/features/image-generator/use-tool-input-display'

import { useVideoToolBar } from './use-video-tool-bar'
import { useVideoToolModeStore } from './video-tool-mode-store'
import { VideoToolAction } from './VideoToolAction'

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

  const handleSelectPreset = (id: string): void => {
    exit()
    setPreset(id)
  }

  const handleClear = (): void => {
    setInput(null)
  }

  return (
    <div className="flex flex-col gap-3 px-3 pt-3" data-video-tool-mode>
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
      <VideoToolAction
        toolKind={tool.toolKind}
        recordId={tool.input?.recordId ?? null}
        isDisabled={tool.isDisabled}
        onRun={tool.run}
      />
    </div>
  )
}
