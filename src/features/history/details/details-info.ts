import { find, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { imageResolutionDisplay } from '@/core/presets/common/display'
import { findImagePreset } from '@/core/presets/image'
import type { ImageOption, ImagePreset } from '@/core/presets/image/types'
import { formatEstimate, formatPriceEstimate, formatRate, formatUsd } from '@/core/pricing/format'
import { priceSourceForTool } from '@/core/pricing/source'
import { showPrice } from '@/core/pricing/visibility'
import { recordSource } from '@/core/record-source'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord, PriceSource } from '@/core/schemas/generation-record'
import {
  type ImageGenerationInput,
  type ImageRecord,
  isImageActive,
} from '@/core/schemas/image-record'
import { isGenerationActiveStatus } from '@/core/types'
import { aspectLabel } from '@/features/shared/aspect-label'
import { type ImageGridItem, imageShareCount } from '@/lib/feed/output-items'
import { formatClock } from '@/lib/format'

export interface CostInfo {
  text: string
  note: string
}

/**
 * Cost text with local zero prices hidden, shared by the header and version rows.
 */
export function visibleCostText(record: GenerationRecord | ImageRecord, text: string): string {
  const usd = record.cost.actualUsd ?? record.cost.estimatedUsd

  if (!showPrice(recordSource(record), usd)) {
    return ''
  }

  return text
}

/**
 * Old builtin tool records stored unknown.
 * Resolve them to local from the kept tool meta.
 */
function recordPriceSource(record: GenerationRecord | ImageRecord): PriceSource {
  const stored = record.cost.priceSource

  if (!isNil(record.tool)) {
    return priceSourceForTool(record.tool.engine, stored)
  }

  return stored
}

interface ActualCostParams {
  actualUsd: number | null
  priceSource: PriceSource
  text: string
}

/**
 * Text for a reported actual cost.
 * Not billed at zero, unknown without a price, null when unreported.
 */
function actualCostText(params: ActualCostParams): CostInfo | null {
  const { actualUsd, priceSource, text } = params

  if (priceSource === 'local') {
    return { text: 'Free', note: '' }
  }

  if (actualUsd === 0) {
    return { text: 'Not billed', note: '' }
  }

  if (isNil(actualUsd)) {
    if (priceSource === 'unknown') {
      return { text: 'Unknown', note: 'Price not reported' }
    }

    return null
  }

  return { text, note: '' }
}

/**
 * Actual amount text, empty when the provider reported no amount.
 */
function actualAmountText(actualUsd: number | null): string {
  if (isNil(actualUsd)) {
    return ''
  }

  return formatUsd(actualUsd)
}

/**
 * The actual amount when it is a finite number, null otherwise.
 */
function finiteActual(actualUsd: number | null): number | null {
  if (isNil(actualUsd) || !Number.isFinite(actualUsd)) {
    return null
  }

  return actualUsd
}

/**
 * Cost text and its estimate or rate note for one record.
 */
export function costInfo(record: GenerationRecord): CostInfo {
  const priceSource = recordPriceSource(record)

  if (isGenerationActiveStatus(record.status)) {
    return {
      text: formatPriceEstimate({ usd: record.cost.estimatedUsd, priceSource }),
      note: '',
    }
  }

  // Cancelled before submit is the only true zero at the job level.
  if (record.status === 'cancelled') {
    return { text: 'Not billed', note: '' }
  }

  const { actualUsd, estimatedUsd, pricePerSec } = record.cost

  const actual = actualCostText({
    actualUsd,
    priceSource,
    text: actualAmountText(actualUsd),
  })

  if (isNil(actual)) {
    return {
      text: formatPriceEstimate({ usd: estimatedUsd, priceSource }),
      note: 'Cost not reported',
    }
  }

  if (isNil(actualUsd) || record.status !== 'completed' || actualUsd === 0) {
    return actual
  }

  if (isNil(estimatedUsd) || isNil(pricePerSec)) {
    return actual
  }

  return {
    text: actual.text,
    note: `${formatEstimate(estimatedUsd)} / ${formatRate(pricePerSec)}`,
  }
}

/** Appends the charge warning when an uncertain call may have billed. */
function chargeNote(record: ImageRecord, note: string): string {
  if (record.cost.mayHaveBeenCharged !== true) {
    return note
  }

  if (note === '') {
    return 'May have been charged'
  }

  return `${note}. May have been charged`
}

/**
 * Actual cost text when reported, null when the provider did not report one.
 */
function reportedImageCost(item: ImageGridItem, suffix: string): CostInfo | null {
  const actual = finiteActual(item.source.cost.actualUsd)
  let costText = ''

  if (!isNil(item.costUsd)) {
    costText = `${formatUsd(item.costUsd)}${suffix}`
  }

  const result = actualCostText({
    actualUsd: actual,
    priceSource: recordPriceSource(item.source),
    text: costText,
  })

  if (isNil(result)) {
    return null
  }

  return { text: result.text, note: chargeNote(item.source, result.note) }
}

/**
 * Cost text for one image share, following the video rule.
 */
export function imageCostInfo(item: ImageGridItem): CostInfo {
  const record = item.source
  const priceSource = recordPriceSource(record)
  const count = imageShareCount(record)
  const suffix = count > 1 ? ' each' : ''
  const price = formatPriceEstimate({ usd: item.costUsd, priceSource })
  const estimate = `${price}${suffix}`
  const reported = reportedImageCost(item, suffix)

  if (isImageActive(record)) {
    return { text: estimate, note: chargeNote(record, '') }
  }

  if (record.status !== 'completed' && record.status !== 'partial') {
    if (!isNil(reported)) {
      return reported
    }

    if (record.cost.mayHaveBeenCharged === true) {
      return { text: estimate, note: chargeNote(record, 'Cost not reported') }
    }

    return { text: 'Not billed', note: '' }
  }

  if (!isNil(reported)) {
    return reported
  }

  return { text: estimate, note: chargeNote(record, 'Cost not reported') }
}

/**
 * Creation time shown in the details footer: the viewed version's own time, the
 * first generation's only when no version is viewed. A record moved to the top by
 * a new tool run then shows when that version was made.
 */
export function detailsCreatedAt(createdAt: string, version: EditVersion | null): string {
  if (isNil(version)) {
    return createdAt
  }

  return version.createdAt
}

export type VideoTimeKind = 'media' | 'run'

/** Media duration or labelled live run time shown at the bottom right of details. */
export interface VideoTimeDisplay {
  kind: VideoTimeKind
  text: string
}

export interface VideoTimeDisplayParams {
  record: GenerationRecord
  version: EditVersion | null
  now?: number | null
}

function mediaDurationSec(record: GenerationRecord, version: EditVersion | null): number | null {
  if (!isNil(version)) {
    return version.durationSec ?? null
  }

  if (!isNil(record.output) && !isNil(record.output.durationSec)) {
    return record.output.durationSec
  }

  if (record.status === 'completed') {
    return record.input.duration
  }

  return null
}

/**
 * Length of the viewed version as m:ss, never a wall time across runs of other versions.
 * A live generation shows only its own labelled run clock.
 */
export function videoTimeDisplay(params: VideoTimeDisplayParams): VideoTimeDisplay | null {
  const { record, version, now } = params
  const durationSec = mediaDurationSec(record, version)

  if (!isNil(durationSec)) {
    return { kind: 'media', text: formatClock(durationSec) }
  }

  if (isNil(now) || !isGenerationActiveStatus(record.status)) {
    return null
  }

  const elapsedSec = (now - new Date(record.createdAt).getTime()) / 1000

  return { kind: 'run', text: `Run ${formatClock(elapsedSec)}` }
}

function optionLabel<T extends string>(
  options: readonly ImageOption<T>[] | null,
  value: T | null,
): string | null {
  if (isNil(options) || isNil(value)) {
    return null
  }

  const match = find(options, (option) => {
    return option.value === value
  })

  return match?.label ?? null
}

function aspectSetting(preset: ImagePreset, input: ImageGenerationInput): string | null {
  if (!preset.aspectRatios.includes(input.aspectRatio)) {
    return null
  }

  return aspectLabel(input.aspectRatio)
}

export interface ImageSettingChip {
  kind: 'resolution' | 'quality' | 'background' | 'aspect'
  label: string
}

/** Chips for the controls the record preset actually supports, in display order. */
export function imageSettingChips(input: ImageGenerationInput): ImageSettingChip[] {
  const preset = findImagePreset(input.presetId)

  // Preset gone: show only the settings the record itself carries.
  if (isNil(preset)) {
    const recordChips: ImageSettingChip[] = []

    if (!isNil(input.resolution)) {
      recordChips.push({ kind: 'resolution', label: input.resolution })
    }

    if (isNonEmptyString(input.aspectRatio)) {
      recordChips.push({ kind: 'aspect', label: aspectLabel(input.aspectRatio) })
    }

    return recordChips
  }

  const chips: ImageSettingChip[] = []

  if (!isNil(input.resolution)) {
    const label = imageResolutionDisplay(preset, {
      resolution: input.resolution,
      aspect: input.aspectRatio,
    }).label

    chips.push({ kind: 'resolution', label })
  }

  const quality = optionLabel(preset.qualities, input.quality)

  if (!isNil(quality)) {
    chips.push({ kind: 'quality', label: quality })
  }

  const background = optionLabel(preset.backgrounds, input.background)

  if (!isNil(background)) {
    chips.push({ kind: 'background', label: background })
  }

  const aspect = aspectSetting(preset, input)

  if (!isNil(aspect)) {
    chips.push({ kind: 'aspect', label: aspect })
  }

  return chips
}

/** Seed of a saved image output, null otherwise. */
export function imageOutputSeed(item: ImageGridItem): number | null {
  if (item.output?.status !== 'saved') {
    return null
  }

  return item.output.seed
}
