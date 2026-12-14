import { isNil } from 'lodash-es'

import { formatEstimate, formatUsd } from '@/core/pricing/format'
import { progressView } from '@/core/progress'
import { cn } from '@/lib/cn'
import { Price } from '@/ui/Price'
import { ProgressMark } from '@/ui/ProgressMark'

interface PriceTextParams {
  usd: number | null
  isApproximate: boolean
}

function priceText(params: PriceTextParams): string | null {
  const { usd, isApproximate } = params

  if (isNil(usd)) {
    return null
  }

  if (isApproximate) {
    return formatEstimate(usd)
  }

  return formatUsd(usd)
}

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

/**
 * Tool verb, or the Generate label.
 */
function actionText(label: string | undefined): string {
  return label ?? 'Generate'
}

interface PanelContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
  isApproximate: boolean
  label: string | undefined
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
  format: (value: number) => string
}

/**
 * Final price above the smaller muted list price.
 */
function priceBlock(params: PriceBlockParams) {
  const { price, list, format } = params

  return (
    <span data-price-block className="flex shrink-0 flex-col items-center leading-tight">
      <span data-price-final className="whitespace-nowrap">
        <Price current={price} format={format} tone="onAccent" />
      </span>
      {!isNil(list) && (
        <span
          data-price-list
          className="text-xxs whitespace-nowrap text-on-accent/55 tabular-nums line-through"
        >
          {list}
        </span>
      )}
    </span>
  )
}

/**
 * Full-width action for the generator panel.
 */
function panelContent(params: PanelContentParams) {
  const {
    isBusy: isWorking,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isApproximate,
    label,
  } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isTool = !isNil(label)
  const isPriceShown = !isTool && isPriceVisible && !isNil(price) && !isWorking
  const format = isApproximate ? formatEstimate : formatUsd
  let list: string | null = null

  if (isPriceShown) {
    list = listText(price, listPrice)
  }

  return (
    <>
      <span data-action-label className="whitespace-nowrap">
        {actionText(label)}
      </span>
      {isWorking && (
        <ProgressMark
          view={progressView({ phase: 'running', progress: null })}
          size={16}
          spinnerTone={tone}
        />
      )}
      {isPriceShown && !isNil(price) && priceBlock({ price, list, format })}
    </>
  )
}

interface CompactContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
  isApproximate: boolean
  label: string | undefined
}

/**
 * Column action for the floating image prompt bar.
 */
function compactContent(params: CompactContentParams) {
  const {
    isBusy: isWorking,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isApproximate,
    label,
  } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const priceLabel = priceText({ usd: price, isApproximate })
  const isTool = !isNil(label)
  const isPriceShown = !isTool && isPriceVisible && !isNil(priceLabel) && !isWorking
  let list: string | null = null

  if (isPriceShown) {
    list = listText(price, listPrice)
  }

  return (
    <>
      <span
        data-action-label
        className={cn(
          'flex items-center gap-1.5 text-xs font-bold whitespace-nowrap',
          !isTool && 'uppercase',
        )}
      >
        {actionText(label)}
        {isWorking && (
          <ProgressMark
            view={progressView({ phase: 'running', progress: null })}
            size={12}
            spinnerTone={tone}
          />
        )}
      </span>
      {isPriceShown &&
        !isNil(price) &&
        priceBlock({ price, list, format: isApproximate ? formatEstimate : formatUsd })}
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
  isApproximate: boolean
  label: string | undefined
}

export function buttonContent(params: ButtonContentParams) {
  const { isCompact, isBusy, isBlocked, price, listPrice, isPriceVisible, isApproximate, label } =
    params

  if (isCompact) {
    return compactContent({
      isBusy,
      isBlocked,
      price,
      listPrice,
      isPriceVisible,
      isApproximate,
      label,
    })
  }

  return panelContent({
    isBusy,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isApproximate,
    label,
  })
}
