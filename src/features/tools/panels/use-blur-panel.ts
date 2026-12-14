'use client'

import { useEffect, useState } from 'react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { HistoryItem } from '@/lib/feed/output-items'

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

  const sources = sortToolSources([
    builtinToolSource({ role: 'blur_background', kind: item.recordKind }),
    ...blurSources,
  ])

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: 'builtin',
  })

  const customSource = customSourceOf(selected)
  const sourceKey = toolSourceKeyOrNull(selected) ?? 'builtin'
  const settings = useBlurSettings({ customSource, sourceKey })
  const focusState = useBlurFocus()

  const preview = useBlurPreview({
    recordId: item.recordId,
    versionId,
    strength: settings.strength,
    focus: focusState.focusRequest,
    isOpen: true,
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
