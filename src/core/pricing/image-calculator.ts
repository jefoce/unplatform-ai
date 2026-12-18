import type { BindingBase } from '../presets/common/binding'
import type { ImagePreset } from '../presets/image/types'
import type { PriceLine } from './line-types'
import type { ImageQuoteContext } from './quote'
import type { LineQuoteResult } from './video-calculator'

export interface ImageLinesQuoteParams {
  preset: ImagePreset
  binding: BindingBase
  ctx: ImageQuoteContext
  lines: readonly PriceLine[]
}

/**
 * Live-line calculator entry for an image context.
 */
export function quoteImageLines(_params: ImageLinesQuoteParams): LineQuoteResult {
  return { quote: null, reason: 'pricing calculator not implemented' }
}
