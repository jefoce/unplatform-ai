'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { pickToolSource } from '../tool-sources'
import { type UpscaleRunSize, upscaleSourceSize } from '../upscale-action'
import { useToolModelDownload } from '../use-tool-model-download'
import { useToolRunGate } from '../use-tool-run-gate'
import { useToolSources } from '../use-tool-sources'
import { useUpscaleRun } from '../use-upscale-run'
import {
  builtinModelIdsOf,
  choiceValuesOf,
  customSourceOf,
  toolOptionOf,
  upscaleScaleOfChoice,
} from './tool-options'
import { useToolOptionValues } from './use-tool-option-values'

const DEFAULT_SCALES: readonly UpscaleScale[] = [2, 4]

function scaleFor(value: string): UpscaleScale | null {
  const direct = upscaleScaleOfChoice(value)

  if (!isNil(direct)) {
    return direct
  }

  return upscaleScaleOfChoice(`x${value}`)
}

function scalesOf(option: UpaiToolOption | null): UpscaleScale[] {
  return choiceValuesOf(option)
    .map(upscaleScaleOfChoice)
    .filter((scale): scale is UpscaleScale => {
      return !isNil(scale)
    })
}

function scalesFor(option: UpaiToolOption | null): readonly UpscaleScale[] {
  const scales = scalesOf(option)

  if (scales.length === 0) {
    return DEFAULT_SCALES
  }

  return scales
}

function pickScale(scales: readonly UpscaleScale[], scale: UpscaleScale): UpscaleScale {
  if (scales.includes(scale)) {
    return scale
  }

  return scales[0] ?? 2
}

interface ResultSizeParams {
  item: HistoryItem
  source: ToolAvailabilityEntry | null
  scale: UpscaleScale
}

function resultSizeFor(params: ResultSizeParams): UpscaleRunSize | null {
  const { item, source, scale } = params

  if (isNil(source)) {
    return null
  }

  const size = upscaleSourceSize(item)

  if (isNil(size)) {
    return null
  }

  return { width: size.width * scale, height: size.height * scale }
}

interface UseUpscalePanelParams {
  item: HistoryItem
  versionId: string | null
  onClose: () => void
}

/**
 * Sources, selection, run controller and close action for the Upscale panel.
 */
export function useUpscalePanel(params: UseUpscalePanelParams) {
  const { item, versionId, onClose } = params
  const { upscaleSources, isUpscaleLoading } = useToolSources(item.recordKind)
  const download = useToolModelDownload({ owner: { toolKind: 'upscale', recordId: item.recordId } })
  const upscale = useUpscaleRun(download)
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'upscale_video' : 'upscale'
  const defaultModelId = defaultModelIdForToolRole(role)
  const [sourceId, setSourceId] = useState<string | null>(null)
  const [scale, setScale] = useState<UpscaleScale>(2)

  const selectedSource = pickToolSource({
    sources: upscaleSources,
    sourceKey: sourceId,
    defaultModelId,
  })

  const customSource = customSourceOf(selectedSource)
  const scaleOption = toolOptionOf(customSource, 'scale')
  const scales = scalesFor(scaleOption)
  const selectedScale = pickScale(scales, scale)
  const optionValues = useToolOptionValues(customSource, ['scale'])
  const resultSize = resultSizeFor({ item, source: selectedSource, scale: selectedScale })
  const isRunning = upscale.isRunning
  const isDisabled = isNil(selectedSource) || isNil(resultSize) || isRunning
  const isTargetVisible = selectedSource?.engine === 'builtin' || !isNil(scaleOption)

  const handleSelectScale = (value: string) => {
    const nextScale = scaleFor(value)

    if (!isNil(nextScale)) {
      setScale(nextScale)
    }
  }

  const gate = useToolRunGate({
    download,
    modelIds: builtinModelIdsOf(selectedSource),
    onRun: () => {
      if (isDisabled || isNil(selectedSource)) {
        return
      }

      void upscale.run([
        {
          item,
          scale: selectedScale,
          modelId: selectedSource.modelId,
          source: selectedSource,
          fromVersionId: versionId,
          toolOptions: optionValues.values,
        },
      ])
    },
  })

  const handleCancel = () => {
    if (upscale.isRunning) {
      void upscale.cancel()
    }

    onClose()
  }

  return {
    sources: upscaleSources,
    isSourcesLoading: isUpscaleLoading,
    upscale,
    download,
    role,
    defaultModelId,
    sourceId,
    setSourceId,
    selectedScale,
    scales,
    isTargetVisible,
    extraOptions: optionValues.options,
    optionValues: optionValues.values,
    handleOptionChange: optionValues.onChange,
    resultSize,
    isRunning,
    isDisabled,
    handleSelectScale,
    handleRun: gate.handleRun,
    handleDownload: gate.handleDownload,
    handleCancel,
  }
}
