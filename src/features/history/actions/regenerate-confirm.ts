import { isNil } from 'lodash-es'

import { findPreset } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { findImagePreset } from '@/core/presets/image'
import { formatUsd } from '@/core/pricing/format'
import { imagePriceContext } from '@/core/pricing/image-context'
import { quote } from '@/core/pricing/quote'
import { videoQuoteContext } from '@/core/pricing/video-context'
import { showPrice } from '@/core/pricing/visibility'
import { referenceSlots } from '@/core/prompt-tokens'
import { recordSource } from '@/core/record-source'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ImageGridItem } from '@/lib/feed/output-items'

function imageCountText(count: number): string {
  if (count === 1) {
    return '1 image'
  }

  return `${count} images`
}

/** Fresh fallback quote for an image input, so a failed run prices the new one. */
function imageQuoteUsd(record: ImageRecord): number | null {
  const preset = findImagePreset(record.input.presetId)

  if (isNil(preset)) {
    return record.cost.estimatedUsd
  }

  const binding = primaryBinding(preset)

  const ctx = imagePriceContext({ preset, input: record.input })

  const result = quote({ preset, binding, ctx })

  return result?.total ?? record.cost.estimatedUsd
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
  if (record.input.tab !== 'references') {
    return { image: 0, video: 0, audio: 0 }
  }

  return referenceSlots(record.input.references, (id) => {
    return record.inputsSnapshot[id]?.kind
  }).counts
}

/**
 * Fresh fallback quote for a video input, ignoring the stored actual cost.
 */
function videoQuoteUsd(record: GenerationRecord): number | null {
  const preset = findPreset(record.input.presetId)

  if (isNil(preset)) {
    return record.cost.estimatedUsd
  }

  const referenceSeconds = record.cost.referenceSeconds ?? 0

  const ctx = videoQuoteContext({
    preset,
    input: {
      resolution: record.input.resolution,
      aspect: record.input.aspectRatio,
      quality: record.input.quality,
      audio: record.input.audio,
      duration: record.input.duration,
      promptChars: record.input.prompt.length,
      references: referenceCounts(record),
      frameImages: frameImageCount(record),
      referenceSeconds,
    },
  })

  const result = quote({ preset, binding: primaryBinding(preset), ctx })

  return result?.total ?? record.cost.estimatedUsd
}

/** ` for ~$x`, empty when a local run was estimated at zero. Custom runs use the stored estimate. */
function priceSuffix<T extends GenerationRecord | ImageRecord>(
  record: T,
  quoteUsd: (record: T) => number | null,
): string {
  const source = recordSource(record)
  let usd = record.cost.estimatedUsd

  if (source.kind !== 'custom') {
    usd = quoteUsd(record)
  }

  if (isNil(usd) || !showPrice(source, usd)) {
    return ''
  }

  return ` for ~${formatUsd(usd)}`
}

/** Confirm copy for an image resubmit, priced from its input or its stored custom estimate. */
export function imageRegenerateDescription(item: ImageGridItem): string {
  const { input } = item.source
  const suffix = priceSuffix(item.source, imageQuoteUsd)

  return `Regenerate ${imageCountText(input.count)}${suffix}?`
}

/** Confirm copy for a video resubmit, priced from its input or its stored custom estimate. */
export function videoRegenerateDescription(record: GenerationRecord): string {
  const suffix = priceSuffix(record, videoQuoteUsd)

  return `Regenerate this video${suffix}?`
}
