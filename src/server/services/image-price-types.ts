import 'server-only'

import type { PriceQuote } from '@/core/pricing/types'
import type { ImageCost } from '@/core/schemas/image-record'

export interface ImagePrice extends Pick<ImageCost, 'priceSource'> {
  estimatedUsd: number | null
  quote: PriceQuote
  rateStamp: string | null
}
