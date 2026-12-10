import { isNil } from 'lodash-es'

import {
  UPSCALE_SCALES,
  upscaleTargetsFor,
  type UpscaleTargetState,
} from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import {
  upscalePixelCap,
  type UpscaleResultSize,
  upscaleResultSize,
} from '@/core/tools/upscale/result-size'
import { rememberedEditVersions, stageVersionIdOf } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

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

  if (scales.length === 0) {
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
  sourceSize: PixelSize | null
  isVideo: boolean
  scale: UpscaleScale
  option: UpaiToolOption | null
}

interface TargetSelection {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
}

function targetSelectionFor(params: TargetSelectionParams): TargetSelection {
  const { sourceSize, isVideo, scale, option } = params
  const media = isVideo ? 'video' : 'image'
  const targets = upscaleTargetsFor({ scales: scalesFor(option), size: sourceSize, media })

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
}

export interface PanelState {
  targets: UpscaleTargetState[]
  selectedScale: UpscaleScale
  resultSize: UpscaleResultSize | null
  resultSizes: UpscaleResultSize[]
  isDisabled: boolean
  isTargetVisible: boolean
}

interface ResultSizeParams {
  sourceSize: PixelSize | null
  isVideo: boolean
  scale: UpscaleScale
}

function resultSizeFor(params: ResultSizeParams): UpscaleResultSize | null {
  const { sourceSize, isVideo, scale } = params

  if (isNil(sourceSize)) {
    return null
  }

  const media = isVideo ? 'video' : 'image'

  return upscaleResultSize({ source: sourceSize, scale, maxPixels: upscalePixelCap(media) })
}

export function panelStateFor(params: PanelStateParams): PanelState {
  const { isVideo, scale, option, source, sourceSizes } = params
  const sourceSize = sourceSizes[0] ?? null
  const selection = targetSelectionFor({ sourceSize, isVideo, scale, option })

  const resultSizes = sourceSizes
    .map((size) => {
      return resultSizeFor({ sourceSize: size, isVideo, scale: selection.selectedScale })
    })
    .filter((size): size is UpscaleResultSize => {
      return !isNil(size)
    })

  const resultSize = resultSizes[0] ?? null

  const target =
    selection.targets.find((candidate) => {
      return candidate.scale === selection.selectedScale
    }) ?? null

  const hasMissingSize = resultSizes.length !== sourceSizes.length
  const isDisabled = hasMissingSize || isRunDisabled({ source, resultSize, target })
  const isTargetVisible = source?.engine === 'builtin' || !isNil(option)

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
}

/**
 * Size of the version the run starts from, never the saved output.
 * Falls back to the saved output before the stack loads or without edits.
 */
export function sourceSizeFor(params: SourceSizeParams): PixelSize | null {
  const { item, versionId, isBatch } = params
  const versions = rememberedEditVersions(item.recordId) ?? undefined
  let id = versionId

  if (isBatch || isNil(id)) {
    id = stageVersionIdOf({ item, versions })
  }

  const version = versions?.find((entry) => {
    return entry.id === id
  })

  if (!isNil(version) && version.width > 0 && version.height > 0) {
    return { width: version.width, height: version.height }
  }

  const fallback = upscaleSourceSize(item)

  if (isNil(fallback)) {
    return null
  }

  return { width: fallback.width, height: fallback.height }
}
