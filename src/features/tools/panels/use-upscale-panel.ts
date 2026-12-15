'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import type { HistoryItem } from '@/lib/feed/output-items'

import { pickToolSource } from '../tool-sources'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRunGate } from '../use-tool-run-gate'
import { useToolSources } from '../use-tool-sources'
import { useUpscaleRun } from '../use-upscale-run'
import { builtinModelIdsOf, customSourceOf, toolOptionOf } from './tool-options'
import {
  applyScale,
  panelStateFor,
  recordIdsOf,
  runRequestsFor,
  sourceSizeFor,
  toolDefaultsOf,
} from './upscale-panel-state'
import { useToolOptionValues } from './use-tool-option-values'

interface UseUpscalePanelParams {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
  onStarted?: () => void
  items?: readonly HistoryItem[]
}

interface UseUpscaleSourceSizesParams {
  items: readonly HistoryItem[]
  versionId: string | null
  isBatch: boolean
}

function useUpscaleSourceSizes(params: UseUpscaleSourceSizesParams) {
  const { items, versionId, isBatch } = params

  const versionsByRecord = useHistoryVersionStore((state) => {
    return state.versionsByRecord
  })

  return items.map((runItem) => {
    return sourceSizeFor({
      item: runItem,
      versionId,
      isBatch,
      versions: versionsByRecord[runItem.recordId] ?? null,
    })
  })
}

/**
 * Sources, selection, run controller and close action for the Upscale panel.
 * With `items`, one run starts for each selected item.
 */
export function useUpscalePanel(params: UseUpscalePanelParams) {
  const { item, versionId, onClose, onStarted, items } = params
  const { upscaleSources, isLoading } = useToolSources(item.recordKind)
  const download = useToolModelDownload({ owner: { toolKind: 'upscale', recordId: item.recordId } })
  const upscale = useUpscaleRun(download)
  const { isVideo, role, defaultModelId } = toolDefaultsOf(item)
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [scale, setScale] = useState<UpscaleScale>(2)

  const selectedSource = pickToolSource({
    sources: upscaleSources,
    sourceKey: sourceId,
    defaultModelId,
  })

  const customSource = customSourceOf(selectedSource)
  const scaleOption = toolOptionOf(customSource, 'scale')

  const isBatch = !isNil(items)
  const sourceSizes = useUpscaleSourceSizes({ items: items ?? [item], versionId, isBatch })
  const optionValues = useToolOptionValues(customSource, ['scale'])

  const { targets, selectedScale, resultSize, resultSizes, isDisabled, isTargetVisible } =
    panelStateFor({
      isVideo,
      scale,
      option: scaleOption,
      source: selectedSource,
      sourceSizes,
      optionValues: optionValues.values,
    })

  const handleSelectScale = (value: string) => {
    applyScale(value, setScale)
  }

  const gate = useToolRunGate({
    download,
    modelIds: builtinModelIdsOf(selectedSource),
    onRun: () => {
      if (isDisabled || isNil(selectedSource)) {
        return
      }

      void upscale.run(
        runRequestsFor({
          item,
          items,
          versionId,
          isBatch,
          source: selectedSource,
          scale: selectedScale,
          toolOptions: optionValues.values,
        }),
      )

      onStarted?.()
    },
  })

  const handleCancel = () => {
    void upscale.cancel(recordIdsOf(item, items))
    onClose()
  }

  return {
    sources: upscaleSources,
    isSourcesLoading: isLoading,
    priceUsd: selectedSource?.priceUsd ?? null,
    download,
    role,
    defaultModelId,
    sourceId,
    setSourceId,
    selectedScale,
    targets,
    isTargetVisible,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
    resultSize,
    resultSizes,
    isDisabled,
    isRunning: upscale.isRunning,
    handleSelectScale,
    handleRun: gate.handleRun,
    handleDownload: gate.handleDownload,
    handleCancel,
  }
}
