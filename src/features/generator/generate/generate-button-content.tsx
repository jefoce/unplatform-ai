import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { progressView } from '@/core/progress'
import { cn } from '@/lib/cn'
import { ProgressMark } from '@/ui/ProgressMark'

interface PriceHintParams {
  isPriceLoading: boolean
  price: number | null
}

/**
 * Why the price is unknown, or null when the button can price the run.
 */
export function priceHint(params: PriceHintParams): string | null {
  const { isPriceLoading, price } = params

  if (isPriceLoading) {
    return 'Getting price'
  }

  if (isNil(price)) {
    return 'Price unavailable'
  }

  return null
}

const ACTION_TEXT = 'Generate'

interface PanelContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
}

function listText(price: number | null, listPrice: number | null): string | null {
  if (isNil(listPrice) || listPrice === price) {
    return null
  }

  return formatUsd(listPrice)
}

interface PriceBlockParams {
  price: number
  list: string | null
  isCompact: boolean
}

/**
 * One line with the muted struck list price, then the final price.
 * Every part takes the label colour and size. A compact bar drops the struck
 * price when the bar is narrower than the price-list container token.
 */
function priceBlock(params: PriceBlockParams) {
  const { price, list, isCompact } = params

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
      <span data-price-final>{formatUsd(price)}</span>
    </span>
  )
}

/**
 * Full-width action for the generator panel.
 */
function panelContent(params: PanelContentParams) {
  const { isBusy: isWorking, isBlocked, price, listPrice, isPriceVisible } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && !isNil(price) && !isWorking
  let list: string | null = null

  if (isPriceShown) {
    list = listText(price, listPrice)
  }

  return (
    <>
      <span data-action-label className="whitespace-nowrap uppercase">
        {ACTION_TEXT}
      </span>
      {isWorking && (
        <ProgressMark
          view={progressView({ phase: 'running', progress: null })}
          size={16}
          spinnerTone={tone}
        />
      )}
      {isPriceShown && !isNil(price) && priceBlock({ price, list, isCompact: false })}
    </>
  )
}

interface CompactContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
}

/**
 * Column action for the floating image prompt bar.
 */
function compactContent(params: CompactContentParams) {
  const { isBusy: isWorking, isBlocked, price, listPrice, isPriceVisible } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && !isNil(price) && !isWorking
  let list: string | null = null

  if (isPriceShown) {
    list = listText(price, listPrice)
  }

  return (
    <>
      <span
        data-action-label
        className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap uppercase"
      >
        {ACTION_TEXT}
        {isWorking && (
          <ProgressMark
            view={progressView({ phase: 'running', progress: null })}
            size={12}
            spinnerTone={tone}
          />
        )}
      </span>
      {isPriceShown && !isNil(price) && priceBlock({ price, list, isCompact: true })}
    </>
  )
}

interface ButtonContentParams {
  isCompact: boolean
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
}

export function buttonContent(params: ButtonContentParams) {
  const { isCompact, isBusy, isBlocked, price, listPrice, isPriceVisible } = params

  if (isCompact) {
    return compactContent({
      isBusy,
      isBlocked,
      price,
      listPrice,
      isPriceVisible,
    })
  }

  return panelContent({
    isBusy,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
  })
}
