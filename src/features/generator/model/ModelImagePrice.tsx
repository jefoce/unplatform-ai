'use client'

import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import { findImagePreset } from '@/core/presets/image'
import { formatEstimate, formatUsd } from '@/core/pricing/format'
import { type FromPrice, fromPrice } from '@/core/pricing/from-price'
import { Price } from '@/ui/Price'

const PRICE_CLASSES = 'ml-auto shrink-0 text-xs whitespace-nowrap text-fg-2'

interface ModelImagePriceProps {
  id: string
  entry: CatalogEntry | null
  fallbackText: string
}

function fallbackNode(text: string) {
  if (text === '') {
    return null
  }

  return <span className={PRICE_CLASSES}>{text}</span>
}

/**
 * Image row price slot: the cheapest option, the discount chip, or the adapter text.
 */
export function ModelImagePrice(props: ModelImagePriceProps) {
  const { id, entry, fallbackText } = props
  const preset = findImagePreset(id)
  const pricing = entry?.pricing ?? null

  if (isNil(preset) || isNil(pricing)) {
    return fallbackNode(fallbackText)
  }

  const price = fromPrice({ kind: 'image', preset, skus: pricing.skus })

  if (isNil(price)) {
    return fallbackNode(fallbackText)
  }

  let listPrice: FromPrice | null = null

  if (pricing.discount > 0) {
    listPrice = fromPrice({ kind: 'image', preset, skus: pricing.listSkus })
  }

  let format = formatUsd

  if (price.isApproximate) {
    format = formatEstimate
  }

  return (
    <span className={PRICE_CLASSES}>
      from{' '}
      <Price
        current={price.usd}
        list={listPrice?.usd ?? null}
        discount={pricing.discount}
        format={format}
        showDiscountLabel
      />
    </span>
  )
}
