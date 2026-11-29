import { isNil } from 'lodash-es'

import { formatEstimate, formatUsd } from '@/core/pricing/format'
import { cn } from '@/lib/cn'
import { Price } from '@/ui/Price'
import { Spinner } from '@/ui/Spinner'

interface PriceTextParams {
  usd: number | null
  isApproximate: boolean
}

function priceText(params: PriceTextParams): string | null {
  const { usd, isApproximate } = params

  if (isNil(usd)) {
    return null
  }

  const marker = isApproximate ? '~' : ''

  return `${marker}${formatUsd(usd)}`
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

interface ActionTextParams {
  label: string | undefined
  activityText: string | null | undefined
  isWorking: boolean
}

/**
 * Tool verb, or its live run text while the job is busy.
 */
function actionText(params: ActionTextParams): string {
  const { label, activityText, isWorking } = params

  if (isWorking && !isNil(activityText)) {
    return activityText
  }

  return label ?? 'Generate'
}

interface PanelContentParams {
  isBusy: boolean
  isDisabled: boolean
  price: number | null
  isPriceVisible: boolean
  listPrice: number | null
  discount: number
  label: string | undefined
  activityText: string | null | undefined
}

/**
 * Full-width action for the generator panel.
 */
function panelContent(params: PanelContentParams) {
  const {
    isBusy: isWorking,
    isDisabled,
    price,
    isPriceVisible,
    listPrice,
    discount,
    label,
    activityText,
  } = params

  const tone = isDisabled ? 'muted' : 'onAccent'
  const isTool = !isNil(label)
  const isPriceShown = !isTool && isPriceVisible && !isNil(price) && !isWorking
  const format = isDisabled ? formatEstimate : formatUsd

  return (
    <>
      {actionText({ label, activityText, isWorking })}
      {isWorking && <Spinner size={16} tone={tone} />}
      {isPriceShown && (
        <Price
          current={price}
          list={listPrice}
          discount={discount}
          format={format}
          tone="onAccent"
        />
      )}
    </>
  )
}

interface CompactContentParams {
  isBusy: boolean
  isDisabled: boolean
  price: number | null
  isPriceVisible: boolean
  isApproximate: boolean
  label: string | undefined
  activityText: string | null | undefined
}

/**
 * Column action for the floating image prompt bar.
 */
function compactContent(params: CompactContentParams) {
  const {
    isBusy: isWorking,
    isDisabled,
    price,
    isPriceVisible,
    isApproximate,
    label,
    activityText,
  } = params

  const tone = isDisabled ? 'muted' : 'onAccent'
  const priceLabel = priceText({ usd: price, isApproximate })
  const isTool = !isNil(label)
  const isPriceShown = !isTool && isPriceVisible && !isNil(priceLabel) && !isWorking

  return (
    <>
      <span className={cn('flex items-center gap-1.5 text-xs font-bold', !isTool && 'uppercase')}>
        {actionText({ label, activityText, isWorking })}
        {isWorking && <Spinner size={12} tone={tone} />}
      </span>
      {isPriceShown && (
        <span className="text-xs font-medium whitespace-nowrap tabular-nums">{priceLabel}</span>
      )}
    </>
  )
}

interface ButtonContentParams {
  isCompact: boolean
  isBusy: boolean
  isDisabled: boolean
  price: number | null
  isPriceVisible: boolean
  listPrice: number | null
  discount: number
  isApproximate: boolean
  label: string | undefined
  activityText: string | null | undefined
}

export function buttonContent(params: ButtonContentParams) {
  const {
    isCompact,
    isBusy,
    isDisabled,
    price,
    isPriceVisible,
    listPrice,
    discount,
    isApproximate,
    label,
    activityText,
  } = params

  if (isCompact) {
    return compactContent({
      isBusy,
      isDisabled,
      price,
      isPriceVisible,
      isApproximate,
      label,
      activityText,
    })
  }

  return panelContent({
    isBusy,
    isDisabled,
    price,
    isPriceVisible,
    listPrice,
    discount,
    label,
    activityText,
  })
}
