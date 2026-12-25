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

  /**
   * True for an edit that bills the clip at the same rate on top of the result.
   */
  billsClip?: boolean
}

function videoRowPrice(params: ModelVideoPriceProps) {
  const { preset, entry } = params

  if (isNil(entry)) {
    return fromPrice({ kind: 'video', preset })
  }

  if (entry.status === 'missing') {
    return null
  }

  const pricing = entry.pricing

  if (isNil(pricing)) {
    return fromPrice({ kind: 'video', preset })
  }

  return fromPrice({
    kind: 'video',
    preset,
    skus: pricing.skus,
    listSkus: pricing.listSkus,
    lines: pricing.lines,
    listLines: pricing.listLines,
    source: pricing.source,
  })
}

/**
 * Video row price slot: the short starting rate or the unknown label.
 */
export function ModelVideoPrice(props: ModelVideoPriceProps) {
  const price = videoRowPrice(props)

  if (isNil(price)) {
    return (
      <span className={cn(PRICE_CLASSES, 'text-fg-2')} data-price-slot>
        {fromPriceText(null)}
      </span>
    )
  }

  const unit = price.isPerSecond ? 'second' : 'image'
  const usd = props.billsClip === true ? price.usd * 2 : price.usd
  const params = { usd, isApproximate: price.isApproximate, unit } as const
  const label = formatStartPriceLabel(params)
  const tone = price.discount > 0 ? 'text-accent' : 'text-fg-2'

  return (
    <Tooltip content={label}>
      <span className={cn(PRICE_CLASSES, tone)} data-price-slot aria-label={label}>
        {formatStartPrice(params)}
      </span>
    </Tooltip>
  )
}
