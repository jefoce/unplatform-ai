import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatRate } from '@/core/pricing/format'
import { pricePerSec } from '@/core/pricing/quote'
import type { Dict } from '@/core/utility-types'

import { videoBadgeText } from './picker-groups'

/**
 * Cheapest effective per-second rate across the model's resolutions.
 */
export function videoRate(preset: VideoPreset, skus?: Dict<number>): number | null {
  const ctx = {
    aspect: preset.defaultAspectRatio,
    audio: preset.audio.default,
    hasVideoInput: false,
  }

  const rates = preset.resolutions
    .map((resolution) => {
      return pricePerSec({ preset, ctx: { ...ctx, resolution }, skus })
    })
    .filter((rate): rate is number => {
      return !isNil(rate)
    })

  if (rates.length > 0) {
    return Math.min(...rates)
  }

  return null
}

function description(preset: VideoPreset): string {
  const badges = videoBadgeText(preset, preset.defaultAspectRatio)
  const parts = [badges.resolutionText, badges.durationText]

  if (preset.audio.supported) {
    parts.push('Audio')
  }

  return parts.filter(Boolean).join(' \u00b7 ')
}

function priceText(preset: VideoPreset, entry: CatalogEntry | null): string {
  const rate = videoRate(preset, entry?.pricing?.skus)

  if (isNil(rate)) {
    return ''
  }

  return `from ${formatRate(rate)}`
}

/** Picker view for a video preset, priced from the live catalog entry when present. */
export function videoPickerModel(preset: VideoPreset, entry: CatalogEntry | null): PickerModel {
  return {
    id: preset.id,
    title: preset.title,
    icon: preset.icon,
    description: description(preset),
    priceText: priceText(preset, entry),
  }
}
