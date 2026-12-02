'use client'

import { isNil } from 'lodash-es'

import {
  RemoveBackgroundToolInputSchema,
  SmoothMotionToolInputSchema,
  type ToolInputs,
  UpscaleToolInputSchema,
} from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import { pickToolSource } from '@/features/tools/tool-sources'
import { useToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useToolSources } from '@/features/tools/use-tool-sources'

import { withToolInputs } from '../generate/tool-bar-body'
import {
  EDGE_LABELS,
  EDGE_VALUES,
  isModelShown,
  SMOOTH_LABELS,
  SMOOTH_VALUES,
  sourcesForTool,
} from '../generate/ToolBarOptionChips'
import { UPSCALE_LABELS, UPSCALE_VALUES } from '../generate/upscale-target-states'
import { SettingsOptionPopover } from '../options/SettingsOptionPopover'
import { useVideoToolModeStore } from './video-tool-mode-store'
import { VideoToolModel } from './VideoToolModel'

interface VideoToolSettingsProps {
  toolKind: ToolKind
}

function scaleOf(inputs: ToolInputs): (typeof UPSCALE_VALUES)[number] {
  const parsed = UpscaleToolInputSchema.safeParse(inputs)

  if (parsed.success && parsed.data.scale === 4) {
    return '4'
  }

  return '2'
}

function edgeOf(inputs: ToolInputs): (typeof EDGE_VALUES)[number] {
  const parsed = RemoveBackgroundToolInputSchema.safeParse(inputs)

  if (parsed.success) {
    return parsed.data.edge
  }

  return 'soft'
}

function modeOf(inputs: ToolInputs): (typeof SMOOTH_VALUES)[number] {
  const parsed = SmoothMotionToolInputSchema.safeParse(inputs)

  if (parsed.success) {
    return parsed.data.mode
  }

  return '2x'
}

/**
 * Tool parameters beside the video panel input, in the settings row slot.
 */
export function VideoToolSettings(props: VideoToolSettingsProps) {
  const { toolKind } = props
  const sources = useToolSources('video')
  const download = useToolModelDownload()

  const inputs = useVideoToolModeStore((state) => {
    return state.inputs
  })

  const source = useVideoToolModeStore((state) => {
    return state.source
  })

  const setInputs = useVideoToolModeStore((state) => {
    return state.setInputs
  })

  const setSource = useVideoToolModeStore((state) => {
    return state.setSource
  })

  const list = sourcesForTool(sources, toolKind)

  const handlePatch = (patch: Record<string, unknown>): void => {
    if (isNil(inputs)) {
      return
    }

    setInputs(withToolInputs(inputs, patch))
  }

  const handleModelSelect = (key: string): void => {
    setSource(pickToolSource({ sources: list, sourceKey: key }))
  }

  const handleScale = (value: string): void => {
    const scale = value === '4' ? 4 : 2

    handlePatch({ scale })
  }

  const handleEdge = (value: string): void => {
    handlePatch({ edge: value })
  }

  const handleMode = (value: string): void => {
    handlePatch({ mode: value })
  }

  if (isNil(inputs)) {
    return null
  }

  return (
    <div data-video-tool-settings className="mt-2 flex flex-wrap justify-end gap-2">
      {isModelShown(toolKind, list.length) && (
        <VideoToolModel
          sources={list}
          source={source ?? pickToolSource({ sources: list, sourceKey: null })}
          onSelect={handleModelSelect}
          onDownloadModels={download.openFor}
        />
      )}

      {toolKind === 'upscale' && (
        <SettingsOptionPopover
          label="Target"
          options={UPSCALE_VALUES}
          labels={UPSCALE_LABELS}
          value={scaleOf(inputs)}
          onValueChange={handleScale}
        />
      )}

      {toolKind === 'remove_background' && (
        <SettingsOptionPopover
          label="Edge"
          options={EDGE_VALUES}
          labels={EDGE_LABELS}
          value={edgeOf(inputs)}
          onValueChange={handleEdge}
        />
      )}

      {toolKind === 'smooth_motion' && (
        <SettingsOptionPopover
          label="Mode"
          options={SMOOTH_VALUES}
          labels={SMOOTH_LABELS}
          value={modeOf(inputs)}
          onValueChange={handleMode}
        />
      )}
    </div>
  )
}
