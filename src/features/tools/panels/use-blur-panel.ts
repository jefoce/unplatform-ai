'use client'

import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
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
import {
  builtinToolSource,
  customSourceOf,
  type NumberOptionRange,
  numberOptionRange,
  toolOptionOf,
} from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

const STRENGTH_FALLBACK = { min: 0, max: 100, step: 1, value: 40 }

interface UseBlurPanelParams {
  item: HistoryItem
  versionId: string | null
}

interface StrengthState {
  sourceKey: string
  value: number
}

function strengthRangeOf(option: UpaiToolOption | null): NumberOptionRange {
  if (isNil(option)) {
    return STRENGTH_FALLBACK
  }

  return numberOptionRange(option, STRENGTH_FALLBACK)
}

/**
 * Strength, live preview and run state for the Blur background panel.
 */
export function useBlurPanel(params: UseBlurPanelParams) {
  const { item, versionId } = params
  const { blurSources } = useToolSources(item.recordKind)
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
  const range = strengthRangeOf(toolOptionOf(customSource, 'strength'))
  const sourceKey = toolSourceKeyOrNull(selected) ?? 'builtin'
  const optionValues = useToolOptionValues(customSource, ['strength'])

  const [strengthState, setStrengthState] = useState<StrengthState>({
    sourceKey,
    value: range.value,
  })

  if (strengthState.sourceKey !== sourceKey) {
    setStrengthState({ sourceKey, value: range.value })
  }

  const preview = useBlurPreview({
    recordId: item.recordId,
    versionId,
    strength: strengthState.value,
    isOpen: true,
  })

  useEffect(() => {
    return () => {
      useBlurPreviewStore.getState().clear()
    }
  }, [])

  const setStrength = (value: number) => {
    setStrengthState({ sourceKey, value })
  }

  const handleSourceSelect = (source: ToolAvailabilityEntry) => {
    setSelectedKey(toolSourceKey(source))
  }

  const handleRun = () => {
    let modelIds: string[] = []

    if (selected?.engine !== 'custom') {
      modelIds = ['depth-anything-3-small']
    }

    download.check({
      modelIds,
      onReady: () => {
        void runs
          .runBlur(strengthState.value, {
            source: customSource,
            toolOptions: optionValues.values,
          })
          .then((result) => {
            openMissingModels(download, result?.record.error)
          })
      },
    })
  }

  return {
    strength: strengthState.value,
    setStrength,
    range,
    preview,
    download,
    isRunning: runs.isBlurRunning,
    handleRun,
    sources,
    selectedKey: toolSourceKeyOrNull(selected),
    handleSourceSelect,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
  }
}
