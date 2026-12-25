import { isNil } from 'lodash-es'

import { findPreset } from '@/core/presets'
import type { ProviderBinding } from '@/core/presets/common/binding'
import { primaryBinding } from '@/core/presets/common/bindings'
import { findImagePreset } from '@/core/presets/image'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatEstimate, formatUsd } from '@/core/pricing/format'
import { imagePriceContext } from '@/core/pricing/image-context'
import { liveQuoteInput } from '@/core/pricing/live-pricing'
import { quote } from '@/core/pricing/quote'
import type { PricingInfo } from '@/core/pricing/types'
import { videoQuoteContext } from '@/core/pricing/video-context'
import { showPrice } from '@/core/pricing/visibility'
import { referenceSlots } from '@/core/prompt-tokens'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { editPricing, editTerms } from '@/core/video-edit/edit-input'
import type { ImageGridItem } from '@/lib/feed/history-item'

function imageCountText(count: number): string {
  if (count === 1) {
    return '1 image'
  }

  return `${count} images`
}

interface QuoteResult {
  usd: number | null
  isApproximate: boolean
}

/** Fresh quote for an image input, using live catalog lines when available. */
function imageQuoteUsd(record: ImageRecord, pricing?: PricingInfo | null): QuoteResult {
  const preset = findImagePreset(record.input.presetId)

  if (isNil(preset)) {
    return { usd: record.cost.estimatedUsd, isApproximate: true }
  }

  const binding = primaryBinding(preset)

  const ctx = imagePriceContext({ preset, input: record.input })

  const live = liveQuoteInput(pricing)
  const result = quote({ preset, binding, ctx, skus: live.skus, lines: live.lines })

  return {
    usd: result?.total ?? record.cost.estimatedUsd,
    isApproximate: result?.isApproximate ?? !live.isLive,
  }
}

function frameImageCount(record: GenerationRecord): number {
  if (record.input.tab !== 'frames') {
    return 0
  }

  let count = 0

  if (!isNil(record.input.frames.start)) {
    count += 1
  }

  if (!isNil(record.input.frames.end)) {
    count += 1
  }

  return count
}

function referenceCounts(record: GenerationRecord) {
  if (record.input.tab === 'frames') {
    return { image: 0, video: 0, audio: 0 }
  }

  return referenceSlots(record.input.references, (id) => {
    return record.inputsSnapshot[id]?.kind
  }).counts
}

interface BilledSeconds {
  output: number
  input: number
}

/**
 * Seconds a new run of the same input bills, or null for an older edit whose record does not
 * know how long its clip was.
 */
function billedSecondsOf(record: GenerationRecord, preset: VideoPreset): BilledSeconds | null {
  const { tab, editSource, duration } = record.input

  if (tab !== 'edit' || isNil(preset.edit)) {
    return { output: duration, input: record.cost.referenceSeconds ?? 0 }
  }

  const clipSec = record.inputsSnapshot[editSource ?? '']?.durationSec

  if (isNil(clipSec)) {
    return null
  }

  const terms = editTerms(preset.edit, clipSec)

  return { output: terms.billedOutputSec, input: terms.billedInputSec }
}

function videoBindingOf(record: GenerationRecord, preset: VideoPreset): ProviderBinding {
  const binding = primaryBinding(preset)

  if (record.input.tab !== 'edit' || isNil(preset.edit)) {
    return binding
  }

  return { ...binding, pricing: editPricing(binding.pricing, preset.edit) }
}

/**
 * Fresh quote for a video input, ignoring the stored actual cost.
 */
function videoQuoteUsd(record: GenerationRecord, pricing?: PricingInfo | null): QuoteResult {
  const preset = findPreset(record.input.presetId)

  if (isNil(preset)) {
    return { usd: record.cost.estimatedUsd, isApproximate: true }
  }

  const seconds = billedSecondsOf(record, preset)

  if (isNil(seconds)) {
    return { usd: record.cost.estimatedUsd, isApproximate: true }
  }

  const ctx = videoQuoteContext({
    preset,
    input: {
      resolution: record.input.resolution,
      aspect: record.input.aspectRatio,
      quality: record.input.quality,
      audio: record.input.audio,
      duration: seconds.output,
      promptChars: record.input.prompt.length,
      references: referenceCounts(record),
      frameImages: frameImageCount(record),
      referenceSeconds: seconds.input,
    },
  })

  const live = liveQuoteInput(pricing)

  const result = quote({
    preset,
    binding: videoBindingOf(record, preset),
    ctx,
    skus: live.skus,
    lines: live.lines,
  })

  return {
    usd: result?.total ?? record.cost.estimatedUsd,
    isApproximate: result?.isApproximate ?? !live.isLive,
  }
}

interface PriceSuffixParams<T> {
  record: T
  quoteUsd: (record: T, pricing?: PricingInfo | null) => QuoteResult
  pricing?: PricingInfo | null
}

/**
 * Approximate suffix for estimates, exact suffix for measured live quotes.
 * Empty when a local run was estimated at zero. Custom runs use the stored estimate.
 */
function priceSuffix<T extends GenerationRecord | ImageRecord>(
  params: PriceSuffixParams<T>,
): string {
  const { record, quoteUsd, pricing } = params
  const source = recordSource(record)
  let usd = record.cost.estimatedUsd
  let isApproximate = true

  if (source.kind !== 'custom') {
    const quoted = quoteUsd(record, pricing)

    usd = quoted.usd
    isApproximate = quoted.isApproximate
  }

  if (isNil(usd) || !showPrice(source, usd)) {
    return ''
  }

  if (isApproximate) {
    return ` for ${formatEstimate(usd)}`
  }

  return ` for ${formatUsd(usd)}`
}

/** Confirm copy for an image resubmit, priced from its input or its stored custom estimate. */
export function imageRegenerateDescription(
  item: ImageGridItem,
  pricing?: PricingInfo | null,
): string {
  const { input } = item.source
  const suffix = priceSuffix({ record: item.source, quoteUsd: imageQuoteUsd, pricing })

  return `Regenerate ${imageCountText(input.count)}${suffix}?`
}

/** Confirm copy for a video resubmit, priced from its input or its stored custom estimate. */
export function videoRegenerateDescription(
  record: GenerationRecord,
  pricing?: PricingInfo | null,
): string {
  const suffix = priceSuffix({ record, quoteUsd: videoQuoteUsd, pricing })

  return `Regenerate this video${suffix}?`
}
