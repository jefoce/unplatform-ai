import type { PickerModel } from '@/core/feed/picker-model'
import type { ImagePreset } from '@/core/presets/image/types'
import { fromPrice, fromPriceText } from '@/core/pricing/from-price'
import type { SkuTable } from '@/core/pricing/types'

/**
 * Picker row for an image preset, priced from the cheapest option.
 */
export function imagePickerModel(preset: ImagePreset, skus?: SkuTable): PickerModel {
  return {
    id: preset.id,
    title: preset.title,
    icon: preset.icon,
    description: preset.description,
    priceText: fromPriceText(fromPrice({ kind: 'image', preset, skus })),
  }
}
