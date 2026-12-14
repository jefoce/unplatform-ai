import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { cn } from '@/lib/cn'

const UNKNOWN_PRICE_TEXT = 'Price unknown'

interface GeneratePriceBlockProps {
  price: number | null
  listPrice: number | null
  isCompact: boolean
}

function finalPriceText(price: number | null): string {
  if (isNil(price)) {
    return UNKNOWN_PRICE_TEXT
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
  const { price, listPrice, isCompact } = props
  const list = listText(price, listPrice)
  const finalText = finalPriceText(price)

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
