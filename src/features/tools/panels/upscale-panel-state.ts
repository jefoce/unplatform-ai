import { isEmpty, isNil } from 'lodash-es'

import {
  UPSCALE_SCALES,
  upscaleTargetsFor,
  type UpscaleTargetState,
} from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { toolResultSizeFor, type UpscaleResultSize } from '@/core/tools/upscale/result-size'
import { stageVersionIdOf } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordCoverVersion } from '@/lib/feed/output-items'

import { type UpscaleRunRequest, upscaleSourceSize, upscaleVersionFor } from '../upscale-action'
import { choiceValuesOf, upscaleScaleOfChoice } from './tool-options'

function scaleFor(value: string): UpscaleScale | null {
  const direct = upscaleScaleOfChoice(value)

  if (!isNil(direct)) {
    return direct
  }

  return upscaleScaleOfChoice(`x${value}`)
}

export function applyScale(value: string, setScale: (scale: UpscaleScale) => void): void {
  const nextScale = scaleFor(value)

  if (!isNil(nextScale)) {
    setScale(nextScale)
  }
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

  if (isEmpty(scales)) {
    return UPSCALE_SCALES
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

interface TargetSelectionParams {
  sourceSizes: readonly (PixelSize | null)[]
  isVideo: boolean
  scale: UpscaleScale
  option: UpaiToolOption | null
}

interface TargetSelection {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
}

interface CombinedTargetParams {
  sourceSizes: readonly (PixelSize | null)[]
  scale: UpscaleScale
  media: 'image' | 'video'
}

/**
 * One scale state for the whole selection. Every source must fit, so one
 * over-limit item disables the scale instead of letting the run fail.
 */
function combinedTarget(params: CombinedTargetParams): UpscaleTargetState {
  const { sourceSizes, scale, media } = params

  for (const size of sourceSizes) {
    const [target] = upscaleTargetsFor({ scales: [scale], size, media })

    if (!isNil(target) && !target.enabled) {
      return target
    }
  }

  return { scale, enabled: true, reason: null }
}

function targetSelectionFor(params: TargetSelectionParams): TargetSelection {
  const { sourceSizes, isVideo, scale, option } = params
  const media = isVideo ? 'video' : 'image'

  const targets = scalesFor(option).map((candidate) => {
    return combinedTarget({ sourceSizes, scale: candidate, media })
  })

  return { targets, selectedScale: pickScale(targets, scale) }
}

interface RunDisabledParams {
  source: ToolAvailabilityEntry | null
  resultSize: UpscaleResultSize | null
  target: UpscaleTargetState | null
}

function isRunDisabled(params: RunDisabledParams): boolean {
  const { source, resultSize, target } = params

  if (isNil(source) || isNil(resultSize)) {
    return true
  }

  return target?.enabled === false
}

export interface PanelStateParams {
  isVideo: boolean
  scale: UpscaleScale
  option: UpaiToolOption | null
  source: ToolAvailabilityEntry | null
  sourceSizes: readonly (PixelSize | null)[]
  optionValues?: Record<string, string | number>
}

export interface PanelState {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
  resultSize: UpscaleResultSize | null
  resultSizes: UpscaleResultSize[]
  isDisabled: boolean
  isTargetVisible: boolean
}

interface ResultSizesParams {
  target: UpscaleTargetState | null
  selection: TargetSelection
  source: ToolAvailabilityEntry | null
  sourceSizes: readonly (PixelSize | null)[]
  isVideo: boolean
  optionValues: Record<string, string | number>
}

function resultSizesOf(params: ResultSizesParams): UpscaleResultSize[] {
  const { target, selection, source, sourceSizes, isVideo, optionValues } = params

  if (isNil(target) || !target.enabled) {
    return []
  }

  const sizes: UpscaleResultSize[] = []

  for (const size of sourceSizes) {
    const resultSize = toolResultSizeFor({
      source,
      sourceSize: size,
      isVideo,
      scale: selection.selectedScale,
      optionValues,
    })

    if (!isNil(resultSize)) {
      sizes.push(resultSize)
    }
  }

  return sizes
}

export function panelStateFor(params: PanelStateParams): PanelState {
  const { isVideo, scale, option, source, sourceSizes, optionValues = {} } = params
  // The scale row is a tool option for every engine, built in or custom.

  const selection = targetSelectionFor({ sourceSizes, isVideo, scale, option })

  const target =
    selection.targets.find((candidate) => {
      return candidate.scale === selection.selectedScale
    }) ?? null

  const resultSizes = resultSizesOf({
    target,
    selection,
    source,
    sourceSizes,
    isVideo,
    optionValues,
  })

  const resultSize = resultSizes[0] ?? null
  const hasMissingSize = resultSizes.length !== sourceSizes.length
  const isDisabled = hasMissingSize || isRunDisabled({ source, resultSize, target })
  const isTargetVisible = !isNil(source)

  return { ...selection, resultSize, resultSizes, isDisabled, isTargetVisible }
}

export interface ToolDefaults {
  isVideo: boolean
  role: ToolRole
  defaultModelId: string | null
}

export function toolDefaultsOf(item: HistoryItem): ToolDefaults {
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'upscale_video' : 'upscale'

  return { isVideo, role, defaultModelId: defaultModelIdForToolRole(role) }
}

export function recordIdsOf(
  item: HistoryItem,
  items: readonly HistoryItem[] | undefined,
): string[] {
  return (items ?? [item]).map((runItem) => {
    return runItem.recordId
  })
}

interface RunRequestsParams {
  item: HistoryItem
  items: readonly HistoryItem[] | undefined
  versionId: string | null
  isBatch: boolean
  source: ToolAvailabilityEntry
  scale: UpscaleScale
  toolOptions: Record<string, string | number>
}

export function runRequestsFor(params: RunRequestsParams): UpscaleRunRequest[] {
  const { item, items, versionId, isBatch, source, scale, toolOptions } = params

  return (items ?? [item]).map((runItem) => {
    return {
      item: runItem,
      scale,
      modelId: source.modelId,
      source,
      fromVersionId: upscaleVersionFor({ item: runItem, isBatch, versionId }),
      toolOptions,
    }
  })
}

interface SourceSizeParams {
  item: HistoryItem
  versionId: string | null
  isBatch: boolean
  versions: readonly EditVersion[] | null
}

function savedSourceSize(item: HistoryItem): PixelSize | null {
  const fallback = upscaleSourceSize(item)

  if (isNil(fallback)) {
    return null
  }

  return { width: fallback.width, height: fallback.height }
}

/**
 * Size of the version the run starts from.
 * A targeted version that is not loaded stays null, never the saved output.
 */
export function sourceSizeFor(params: SourceSizeParams): PixelSize | null {
  const { item, versionId, isBatch, versions } = params

  let id = versionId

  if (isBatch || isNil(id)) {
    id = stageVersionIdOf({ item, versions: versions ?? undefined })
  }

  if (isNil(id)) {
    return savedSourceSize(item)
  }

  const version = versions?.find((entry) => {
    const isSelected = entry.id === id || entry.toolId === id

    return isSelected && entry.status === 'completed'
  })

  if (!isNil(version) && version.width > 0 && version.height > 0) {
    return { width: version.width, height: version.height }
  }

  // A pending run id has no completed version yet. With no edit stack the run
  // starts from the saved output, so keep showing its size.
  if (isNil(recordCoverVersion(item))) {
    return savedSourceSize(item)
  }

  return null
}
