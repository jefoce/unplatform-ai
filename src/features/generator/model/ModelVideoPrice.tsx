'use client'

import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatRate } from '@/core/pricing/format'
import { formatFromRate, type FromPrice, fromPrice } from '@/core/pricing/from-price'
import { Price } from '@/ui/Price'

const PRICE_CLASSES =
  'ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2 @max-[340px]:[&_.line-through]:hidden'

interface RowPrice {
  current: FromPrice
  list: FromPrice | null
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

  const discount = pricing?.discount ?? 0
  let list: FromPrice | null = null

  if (discount > 0) {
    list = fromPrice({ kind: 'video', preset, skus: pricing?.listSkus })
  }

  return { current, list, discount }
}

/**
 * Video row price slot: from price, discount chip, or the unknown label.
 */
export function ModelVideoPrice(props: ModelVideoPriceProps) {
  const { preset, entry } = props
  let price: RowPrice | null = null

  if (entry?.status !== 'missing') {
    price = rowPrice(preset, entry)
  }

  if (isNil(price)) {
    return <span className={PRICE_CLASSES}>Price unknown</span>
  }

  let format = formatRate

  if (price.current.isApproximate) {
    format = formatApproxRate
  }

  return (
    <span className={PRICE_CLASSES}>
      from{' '}
      <Price
        current={price.current.usd}
        list={price.list?.usd ?? null}
        discount={price.discount}
        format={format}
        showDiscountLabel
      />
    </span>
  )
}
