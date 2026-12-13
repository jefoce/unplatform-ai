'use client'

import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatRate } from '@/core/pricing/format'
import { formatFromRate, type FromPrice, fromPrice } from '@/core/pricing/from-price'
import { Price } from '@/ui/Price'

const PRICE_CLASSES = 'ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2'

interface RowPrice {
  current: FromPrice
  discount: number
}

interface ModelVideoPriceProps {
  preset: VideoPreset
  entry: CatalogEntry | null
}

function formatApproxRate(value: number): string {
  return formatFromRate({ value, isApproximate: true })
}

function rowPrice(preset: VideoPreset, entry: CatalogEntry | null): RowPrice | null {
  const pricing = entry?.pricing
  const current = fromPrice({ kind: 'video', preset, skus: pricing?.skus })

  if (isNil(current)) {
    return null
  }

  return { current, discount: pricing?.discount ?? 0 }
}

/**
 * Video row price slot: from price or the unknown label.
 */
export function ModelVideoPrice(props: ModelVideoPriceProps) {
  const { preset, entry } = props
  let price: RowPrice | null = null

  if (entry?.status !== 'missing') {
    price = rowPrice(preset, entry)
  }

  if (isNil(price)) {
    return (
      <span className={PRICE_CLASSES} data-price-slot>
        Price unknown
      </span>
    )
  }

  let format = formatRate

  if (price.current.isApproximate) {
    format = formatApproxRate
  }

  return (
    <span className={PRICE_CLASSES} data-price-slot>
      from <Price current={price.current.usd} discount={price.discount} format={format} />
    </span>
  )
}
