'use client'

import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import { findImagePreset } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import { formatStartPrice, formatStartPriceLabel } from '@/core/pricing/format'
import { fromPrice, fromPriceText } from '@/core/pricing/from-price'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

const PRICE_CLASSES = 'ml-auto shrink-0 text-xs whitespace-nowrap tabular-nums'

interface ModelImagePriceProps {
  id: string
  entry: CatalogEntry | null
  fallbackText: string
}

function fallbackNode(text: string) {
  if (text === '') {
    return null
  }

  return (
    <span className={cn(PRICE_CLASSES, 'text-fg-2')} data-price-slot>
      {text}
    </span>
  )
}

function isMissingEntry(entry: CatalogEntry | null): boolean {
  return entry?.status === 'missing'
}

function imagePriceOf(preset: ImagePreset | null, entry: CatalogEntry | null) {
  if (isNil(preset)) {
    return null
  }

  const pricing = entry?.pricing

  if (isNil(pricing)) {
    return fromPrice({ kind: 'image', preset })
  }

  return fromPrice({
    kind: 'image',
    preset,
    skus: pricing.skus,
    lines: pricing.lines,
    source: pricing.source,
  })
}

/**
 * Image row price slot: the short starting price or the adapter text.
 */
export function ModelImagePrice(props: ModelImagePriceProps) {
  const { id, entry, fallbackText } = props

  if (isMissingEntry(entry)) {
    return fallbackNode(fromPriceText(null))
  }

  const preset = findImagePreset(id)

  if (isNil(preset)) {
    return fallbackNode(fallbackText)
  }

  const price = imagePriceOf(preset, entry)

  if (isNil(price)) {
    return fallbackNode(fallbackText)
  }

  const params = { usd: price.usd, isApproximate: price.isApproximate, unit: 'image' } as const
  const isDiscounted = (entry?.pricing?.discount ?? 0) > 0
  const tone = isDiscounted ? 'text-accent' : 'text-fg-2'

  return (
    <Tooltip content="Starting price">
      <span
        className={cn(PRICE_CLASSES, tone)}
        data-price-slot
        aria-label={formatStartPriceLabel(params)}
      >
        {formatStartPrice(params)}
      </span>
    </Tooltip>
  )
}
