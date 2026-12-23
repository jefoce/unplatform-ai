import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { PickerModel } from '@/core/feed/picker-model'
import type { ImagePreset } from '@/core/presets/image/types'
import { fromPrice, fromPriceText } from '@/core/pricing/from-price'
import type { SkuTable } from '@/core/pricing/types'

function isCatalogEntry(value: SkuTable | CatalogEntry): value is CatalogEntry {
  return 'presetId' in value && 'pricing' in value
}

function pickerPrice(preset: ImagePreset, source?: SkuTable | CatalogEntry | null) {
  if (isNil(source)) {
    return fromPrice({ kind: 'image', preset })
  }

  if (isCatalogEntry(source)) {
    const pricing = source.pricing

    return fromPrice({
      kind: 'image',
      preset,
      skus: pricing?.skus,
      listSkus: pricing?.listSkus,
      lines: pricing?.lines,
      listLines: pricing?.listLines,
      source: pricing?.source,
    })
  }

  return fromPrice({ kind: 'image', preset, skus: source })
}

/**
 * Picker row for an image preset, priced from the cheapest option.
 */
export function imagePickerModel(
  preset: ImagePreset,
  source?: SkuTable | CatalogEntry | null,
): PickerModel {
  return {
    id: preset.id,
    title: preset.title,
    icon: preset.icon,
    description: preset.description,
    priceText: fromPriceText(pickerPrice(preset, source)),
  }
}
