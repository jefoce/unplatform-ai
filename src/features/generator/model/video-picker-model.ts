import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import type { VideoPreset } from '@/core/presets/video/types'
import { fromPrice, fromPriceText } from '@/core/pricing/from-price'

import { videoBadgeText } from './picker-groups'

function description(preset: VideoPreset): string {
  const badges = videoBadgeText(preset, preset.defaultAspectRatio)
  const parts = [badges.resolutionText, badges.durationText]

  if (preset.audio.supported) {
    parts.push('Audio')
  }

  return parts.filter(Boolean).join(' \u00b7 ')
}

function priceText(preset: VideoPreset, entry: CatalogEntry | null): string {
  return fromPriceText(
    fromPrice({
      kind: 'video',
      preset,
      skus: entry?.pricing?.skus,
      lines: entry?.pricing?.lines,
      source: entry?.pricing?.source,
    }),
  )
}

/**
 * Picker view for a video preset, priced from the live catalog entry when present.
 */
export function videoPickerModel(preset: VideoPreset, entry: CatalogEntry | null): PickerModel {
  return {
    id: preset.id,
    title: preset.title,
    icon: preset.icon,
    description: description(preset),
    priceText: priceText(preset, entry),
  }
}
