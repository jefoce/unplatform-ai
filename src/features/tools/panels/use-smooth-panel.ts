'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { SMOOTH_MOTION_MODES } from '@/core/tools/smooth-motion'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

import { openMissingModels } from '../open-missing-models'
import { durationOf } from '../tool-item-meta'
import {
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from '../tool-sources'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRuns } from '../use-tool-runs'
import { useToolSources } from '../use-tool-sources'
import {
  builtinToolSource,
  choiceValuesOf,
  customSourceOf,
  type SmoothMode,
  smoothModeOfChoice,
  toolOptionOf,
} from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

interface ReportedFps {
  sourceKey: string
  fps: number
}

interface UseSmoothPanelParams {
  item: HistoryItem
  versionId: string | null
}

function reportedFpsFor(state: ReportedFps | null, sourceKey: string): number | null {
  if (isNil(state) || state.sourceKey !== sourceKey) {
    return null
  }

  return state.fps
}

function allowedModesOf(source: ToolAvailabilityEntry | null): SmoothMode[] {
  const options = choiceValuesOf(toolOptionOf(source, 'mode'))

  const modes = options.map(smoothModeOfChoice).filter((mode): mode is SmoothMode => {
    return !isNil(mode)
  })

  if (modes.length === 0) {
    return [...SMOOTH_MOTION_MODES]
  }

  return modes
}

/**
 * Duration, source fps and run state for the Smooth motion panel.
 */
export function useSmoothPanel(params: UseSmoothPanelParams) {
  const { item, versionId } = params
  const { smoothSources, isLoading } = useToolSources(item.recordKind)
  const runs = useToolRuns({ item, versionId })

  const download = useToolModelDownload({
    owner: { toolKind: 'smooth_motion', recordId: item.recordId },
  })

  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [reportedFps, setReportedFps] = useState<ReportedFps | null>(null)

  const sources = sortToolSources([
    builtinToolSource({ role: 'smooth_motion', kind: item.recordKind }),
    ...smoothSources,
  ])

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: 'builtin',
  })

  const customSource = customSourceOf(selected)
  const optionValues = useToolOptionValues(customSource, ['mode'])

  const handleSourceSelect = (source: ToolAvailabilityEntry) => {
    setSelectedKey(toolSourceKey(source))
  }

  const handleRun = (mode: SmoothMode) => {
    let modelIds: string[] = []

    if (isNil(customSource)) {
      modelIds = ['rife-4']
    }

    download.check({
      modelIds,
      onReady: () => {
        void runs
          .runSmooth(mode, { source: customSource, toolOptions: optionValues.values })
          .then((result) => {
            if (openMissingModels(download, result?.record.error)) {
              return
            }

            if (isNil(result)) {
              return
            }

            const fps = result.record.outputs.find((output) => {
              return output.role === 'primary'
            })?.fps

            if (typeof fps === 'number') {
              setReportedFps({ sourceKey: optionValues.sourceKey, fps })
            }
          })
      },
    })
  }

  return {
    sourceFps: customSource?.fps ?? null,
    reportedFps: reportedFpsFor(reportedFps, optionValues.sourceKey),
    durationSec: durationOf(item),
    download,
    isRunning: runs.isSmoothRunning,
    handleRun,
    sources,
    isSourcesLoading: isLoading,
    selectedKey: toolSourceKeyOrNull(selected),
    handleSourceSelect,
    allowedModes: allowedModesOf(customSource),
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
