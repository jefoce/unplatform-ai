'use client'

import { isNil } from 'lodash-es'

import type { CatalogEntry } from '@/core/catalog'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatStartPrice, formatStartPriceLabel } from '@/core/pricing/format'
import { fromPrice, fromPriceText } from '@/core/pricing/from-price'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

const PRICE_CLASSES = 'ml-auto shrink-0 text-xs whitespace-nowrap tabular-nums'

interface ModelVideoPriceProps {
  preset: VideoPreset
  entry: CatalogEntry | null
}

function videoRowPrice(params: ModelVideoPriceProps) {
  const { preset, entry } = params

  if (entry?.status === 'missing') {
    return null
  }

  return fromPrice({
    kind: 'video',
    preset,
    skus: entry?.pricing?.skus,
    lines: entry?.pricing?.lines,
    source: entry?.pricing?.source,
  })
}

/**
 * Video row price slot: the short starting rate or the unknown label.
 */
export function ModelVideoPrice(props: ModelVideoPriceProps) {
  const { entry } = props
  const price = videoRowPrice(props)

  if (isNil(price)) {
    return (
      <span className={cn(PRICE_CLASSES, 'text-fg-2')} data-price-slot>
        {fromPriceText(null)}
      </span>
    )
  }

  const unit = price.isPerSecond ? 'second' : 'image'
  const params = { usd: price.usd, isApproximate: price.isApproximate, unit } as const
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
