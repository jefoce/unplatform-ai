import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import { progressView } from '@/core/progress'
import { cn } from '@/lib/cn'
import { ProgressMark } from '@/ui/ProgressMark'

interface PriceHintParams {
  isPriceLoading: boolean
  price: number | null
  isPriceUnknown?: boolean
}

interface PriceBlockingParams {
  isPriceLoading: boolean
  price: number | null
  isPriceUnknown: boolean
}

/**
 * Why the price is unknown, or null when the button can price the run.
 */
export function priceHint(params: PriceHintParams): string | null {
  const { isPriceLoading, price, isPriceUnknown } = params

  if (isPriceLoading) {
    return 'Getting price'
  }

  if (isPriceUnknown === true) {
    return 'Price unknown'
  }

  if (isNil(price)) {
    return 'Price unavailable'
  }

  return null
}

/**
 * True when a missing price stops the run.
 * A mask run whose price is unknown stays allowed, the server prices it.
 */
export function isPriceBlocking(params: PriceBlockingParams): boolean {
  const { isPriceLoading, price, isPriceUnknown } = params

  if (isPriceLoading) {
    return true
  }

  if (isNil(price)) {
    return !isPriceUnknown
  }

  return false
}

const ACTION_TEXT = 'Generate'
const UNKNOWN_PRICE_TEXT = 'Price unknown'

interface PanelContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
  isPriceUnknown?: boolean
}

function listText(price: number | null, listPrice: number | null): string | null {
  if (isNil(listPrice) || listPrice === price) {
    return null
  }

  return formatUsd(listPrice)
}

interface PriceBlockParams {
  price: number | null
  list: string | null
  isCompact: boolean
}

/**
 * One line with the muted struck list price, then the final price.
 * Every part takes the label colour and size. A compact bar drops the struck
 * price when the bar is narrower than the price-list container token.
 */
function finalPriceText(price: number | null): string {
  if (isNil(price)) {
    return UNKNOWN_PRICE_TEXT
  }

  return formatUsd(price)
}

function priceBlock(params: PriceBlockParams) {
  const { price, list, isCompact } = params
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

/**
 * Full-width action for the generator panel.
 */
function panelContent(params: PanelContentParams) {
  const { isBusy: isWorking, isBlocked, price, listPrice, isPriceVisible, isPriceUnknown } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && (!isNil(price) || isPriceUnknown === true) && !isWorking
  let list: string | null = null

  if (isPriceShown && !isNil(price)) {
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
      {isPriceShown && priceBlock({ price, list, isCompact: false })}
    </>
  )
}

interface CompactContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
  isPriceUnknown?: boolean
}

/**
 * Column action for the floating image prompt bar.
 */
function compactContent(params: CompactContentParams) {
  const { isBusy: isWorking, isBlocked, price, listPrice, isPriceVisible, isPriceUnknown } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && (!isNil(price) || isPriceUnknown === true) && !isWorking
  let list: string | null = null

  if (isPriceShown && !isNil(price)) {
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
      {isPriceShown && priceBlock({ price, list, isCompact: true })}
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
  isPriceUnknown?: boolean
}

export function buttonContent(params: ButtonContentParams) {
  const { isCompact, isBusy, isBlocked, price, listPrice, isPriceVisible, isPriceUnknown } = params

  if (isCompact) {
    return compactContent({
      isBusy,
      isBlocked,
      price,
      listPrice,
      isPriceVisible,
      isPriceUnknown,
    })
  }

  return panelContent({
    isBusy,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isPriceUnknown,
  })
}
