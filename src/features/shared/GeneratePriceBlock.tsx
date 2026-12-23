import { isNil } from 'lodash-es'

import { formatEstimate, formatUsd } from '@/core/pricing/format'
import { cn } from '@/lib/cn'

const UNKNOWN_PRICE_TEXT = 'Price unknown'

interface GeneratePriceBlockProps {
  price: number | null
  listPrice: number | null
  isCompact: boolean
  isApproximate?: boolean
}

function finalPriceText(price: number | null, isApproximate: boolean): string {
  if (isNil(price)) {
    return UNKNOWN_PRICE_TEXT
  }

  if (isApproximate) {
    return formatEstimate(price)
  }

  return formatUsd(price)
}

function listText(price: number | null, listPrice: number | null): string | null {
  if (isNil(price) || isNil(listPrice) || listPrice === price) {
    return null
  }

  return formatUsd(listPrice)
}

/**
 * One line with the muted struck list price, then the final price.
 * Every part takes the label colour and size. A compact bar drops the struck
 * price when the bar is narrower than the price-list container token.
 */
export function GeneratePriceBlock(props: GeneratePriceBlockProps) {
  const { price, listPrice, isCompact, isApproximate = false } = props
  const list = listText(price, listPrice)
  const finalText = finalPriceText(price, isApproximate)

  return (
    <span
      data-price-block
      className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap tabular-nums"
    >
      {!isNil(list) && (
        <span
          data-price-list
          className={cn('line-through opacity-55', isCompact && '@max-price-list:hidden')}
        >
          {list}
        </span>
      )}
      <span data-price-final>{finalText}</span>
    </span>
  )
}
