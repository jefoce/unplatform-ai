'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import { type UpscaleTargetState, upscaleTargetState } from '@/core/edits/tool-availability'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

import { pickToolSource } from '../tool-sources'
import { type UpscaleRunSize, upscaleSourceSize, upscaleVersionFor } from '../upscale-action'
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

function pickScale(targets: readonly UpscaleTargetState[], scale: UpscaleScale): UpscaleScale {
  const enabled = targets.filter((target) => {
    return target.enabled
  })

  const isEnabled = enabled.some((target) => {
    return target.scale === scale
  })

  if (isEnabled) {
    return scale
  }

  return enabled[0]?.scale ?? scale
}

interface TargetStatesParams {
  scales: readonly UpscaleScale[]
  size: UpscaleRunSize | null
  media: 'image' | 'video'
}

function targetStatesFor(params: TargetStatesParams): UpscaleTargetState[] {
  const { scales, size, media } = params

  if (isNil(size)) {
    return scales.map((scale) => {
      return { scale, enabled: true, reason: null }
    })
  }

  return scales.map((scale) => {
    return upscaleTargetState({ size, scale, media })
  })
}

interface TargetSelectionParams {
  item: HistoryItem
  isVideo: boolean
  scale: UpscaleScale
  option: UpaiToolOption | null
}

interface TargetSelection {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
}

function targetSelectionFor(params: TargetSelectionParams): TargetSelection {
  const { item, isVideo, scale, option } = params
  const size = upscaleSourceSize(item)
  const media = isVideo ? 'video' : 'image'
  const targets = targetStatesFor({ scales: scalesFor(option), size, media })

  return { targets, selectedScale: pickScale(targets, scale) }
}

interface RunDisabledParams {
  source: ToolAvailabilityEntry | null
  resultSize: UpscaleRunSize | null
  target: UpscaleTargetState | null
}

function isRunDisabled(params: RunDisabledParams): boolean {
  const { source, resultSize, target } = params

  if (isNil(source) || isNil(resultSize)) {
    return true
  }

  return target?.enabled === false
}

interface PanelStateParams {
  item: HistoryItem
  isVideo: boolean
  scale: UpscaleScale
  option: UpaiToolOption | null
  source: ToolAvailabilityEntry | null
}

interface PanelState {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
  resultSize: UpscaleRunSize | null
  isDisabled: boolean
  isTargetVisible: boolean
}

function panelStateFor(params: PanelStateParams): PanelState {
  const { item, isVideo, scale, option, source } = params
  const selection = targetSelectionFor({ item, isVideo, scale, option })
  const resultSize = resultSizeFor({ item, source, scale: selection.selectedScale })

  const target =
    selection.targets.find((candidate) => {
      return candidate.scale === selection.selectedScale
    }) ?? null

  const isDisabled = isRunDisabled({ source, resultSize, target })
  const isTargetVisible = source?.engine === 'builtin' || !isNil(option)

  return { ...selection, resultSize, isDisabled, isTargetVisible }
}

interface ToolDefaults {
  isVideo: boolean
  role: ToolRole
  defaultModelId: string | null
}

function toolDefaultsOf(item: HistoryItem): ToolDefaults {
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'upscale_video' : 'upscale'

  return { isVideo, role, defaultModelId: defaultModelIdForToolRole(role) }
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
  items?: readonly HistoryItem[]
}

/**
 * Sources, selection, run controller and close action for the Upscale panel.
 * With `items`, one run starts for each selected item.
 */
export function useUpscalePanel(params: UseUpscalePanelParams) {
  const { item, versionId, onClose, items } = params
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

  const { targets, selectedScale, resultSize, isDisabled, isTargetVisible } = panelStateFor({
    item,
    isVideo,
    scale,
    option: scaleOption,
    source: selectedSource,
  })

  const optionValues = useToolOptionValues(customSource, ['scale'])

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

      const isBatch = !isNil(items)
      const runItems = items ?? [item]

      void upscale.run(
        runItems.map((runItem) => {
          return {
            item: runItem,
            scale: selectedScale,
            modelId: selectedSource.modelId,
            source: selectedSource,
            fromVersionId: upscaleVersionFor({ item: runItem, isBatch, versionId }),
            toolOptions: optionValues.values,
          }
        }),
      )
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
    isSourcesLoading: isLoading,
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
    isDisabled,
    handleSelectScale,
    handleRun: gate.handleRun,
    handleDownload: gate.handleDownload,
    handleCancel,
  }
}
