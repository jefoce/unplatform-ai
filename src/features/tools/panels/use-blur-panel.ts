'use client'

import { useEffect, useState } from 'react'

import type { RecordKind } from '@/core/feed/grid-item'
import { FOCUS_SPEC } from '@/core/tools/tool-option-number-specs'
import { numberRangeOf } from '@/core/tools/tool-option-resolve'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/history-item'

import { useBlurPreviewStore } from '../blur-preview-store'
import { openMissingModels } from '../open-missing-models'
import {
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from '../tool-sources'
import { useBlurPreview } from '../use-blur-preview'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRuns } from '../use-tool-runs'
import { useToolSources } from '../use-tool-sources'
import { builtinToolSource, customSourceOf } from './tool-options'
import { useBlurFocus } from './use-blur-focus'
import { useBlurSettings } from './use-blur-settings'

const BLUR_MODEL_IDS = ['u2net', 'depth-anything-3-small']

interface BlurSourcesParams {
  recordKind: RecordKind
  blurSources: ToolAvailabilityEntry[]
}

function blurSourcesOf(params: BlurSourcesParams): ToolAvailabilityEntry[] {
  const { recordKind, blurSources } = params

  return sortToolSources([
    builtinToolSource({ role: 'blur_background', kind: recordKind }),
    ...blurSources,
  ])
}

interface UseBlurPanelParams {
  item: HistoryItem
  versionId: string | null
}

/**
 * Strength, live preview and run state for the Blur background panel.
 */
export function useBlurPanel(params: UseBlurPanelParams) {
  const { item, versionId } = params
  const { blurSources, isLoading } = useToolSources(item.recordKind)
  const runs = useToolRuns({ item, versionId })

  const download = useToolModelDownload({
    owner: { toolKind: 'blur_background', recordId: item.recordId },
  })

  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const sources = blurSourcesOf({ recordKind: item.recordKind, blurSources })

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: 'builtin',
  })

  const customSource = customSourceOf(selected)
  const sourceKey = toolSourceKeyOrNull(selected) ?? 'builtin'
  const settings = useBlurSettings({ customSource, sourceKey })
  const focusRange = numberRangeOf(FOCUS_SPEC, customSource)
  const focusState = useBlurFocus({ sourceKey, fallback: focusRange.defaultValue ?? 50 })

  const preview = useBlurPreview({
    recordId: item.recordId,
    uploadId: null,
    versionId,
    strength: settings.strength,
    focus: focusState.focusRequest,
    isOpen: true,
    attempt: 0,
  })

  useEffect(() => {
    return () => {
      useBlurPreviewStore.getState().clear()
    }
  }, [])

  const handleSourceSelect = (source: ToolAvailabilityEntry) => {
    setSelectedKey(toolSourceKey(source))
  }

  const handleRun = () => {
    let modelIds: string[] = []

    if (selected?.engine !== 'custom') {
      modelIds = BLUR_MODEL_IDS
    }

    download.check({
      modelIds,
      onReady: () => {
        void runs
          .runBlur({
            strength: settings.strength,
            focus: focusState.focusRequest,
            source: customSource,
            toolOptions: settings.optionValues.values,
          })
          .then((result) => {
            openMissingModels(download, result?.record.error)
          })
      },
    })
  }

  return {
    strength: settings.strength,
    setStrength: settings.setStrength,
    range: settings.range,
    focusRange,
    focus: focusState.focus,
    isAutoFocus: focusState.isAutoFocus,
    setFocus: focusState.setFocus,
    setAutoFocus: focusState.setAutoFocus,
    preview,
    download,
    isRunning: runs.isBlurRunning,
    handleRun,
    sources,
    isSourcesLoading: isLoading,
    selectedKey: toolSourceKeyOrNull(selected),
    priceUsd: selected?.priceUsd ?? null,
    handleSourceSelect,
    extraOptions: settings.optionValues.options,
    optionValues: settings.optionValues.values,
    handleOptionChange: settings.optionValues.onChange,
  }
}
