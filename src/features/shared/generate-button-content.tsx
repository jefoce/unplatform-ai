import { isNil } from 'lodash-es'

import { progressView } from '@/core/progress'
import { GenerateActionLabel } from '@/features/shared/GenerateActionLabel'
import { GeneratePriceBlock } from '@/features/shared/GeneratePriceBlock'
import { PRICE_LOADING_REASON, PRICE_UNAVAILABLE_REASON } from '@/features/shared/price-reason'
import { ProgressMark } from '@/ui/ProgressMark'

interface PriceHintParams {
  isPriceLoading: boolean
  price: number | null
  isPriceUnknown?: boolean
  isLearned?: boolean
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
  const { isPriceLoading, price, isPriceUnknown, isLearned } = params

  if (isPriceLoading) {
    return PRICE_LOADING_REASON
  }

  if (isPriceUnknown === true) {
    return 'Price unknown'
  }

  if (isNil(price)) {
    return PRICE_UNAVAILABLE_REASON
  }

  if (isLearned === true) {
    return 'Based on your last run'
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

interface PanelContentParams {
  isBusy: boolean
  isBlocked: boolean
  price: number | null
  listPrice: number | null
  isPriceVisible: boolean
  isPriceUnknown?: boolean
  isApproximate?: boolean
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
    isPriceUnknown,
    isApproximate,
  } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && (!isNil(price) || isPriceUnknown === true) && !isWorking

  return (
    <>
      <GenerateActionLabel isCompact={false} />
      {isWorking && (
        <ProgressMark
          view={progressView({ phase: 'running', progress: null })}
          size={16}
          spinnerTone={tone}
        />
      )}
      {isPriceShown && (
        <GeneratePriceBlock
          price={price}
          listPrice={listPrice}
          isCompact={false}
          isApproximate={isApproximate}
        />
      )}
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
  isApproximate?: boolean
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
    isPriceUnknown,
    isApproximate,
  } = params

  const tone = isBlocked ? 'disabled' : 'onAccent'
  const isPriceShown = isPriceVisible && (!isNil(price) || isPriceUnknown === true) && !isWorking

  return (
    <>
      <GenerateActionLabel isCompact>
        {isWorking && (
          <ProgressMark
            view={progressView({ phase: 'running', progress: null })}
            size={12}
            spinnerTone={tone}
          />
        )}
      </GenerateActionLabel>
      {isPriceShown && (
        <GeneratePriceBlock
          price={price}
          listPrice={listPrice}
          isCompact
          isApproximate={isApproximate}
        />
      )}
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
  isApproximate?: boolean
}

export function buttonContent(params: ButtonContentParams) {
  const {
    isCompact,
    isBusy,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isPriceUnknown,
    isApproximate,
  } = params

  if (isCompact) {
    return compactContent({
      isBusy,
      isBlocked,
      price,
      listPrice,
      isPriceVisible,
      isPriceUnknown,
      isApproximate,
    })
  }

  return panelContent({
    isBusy,
    isBlocked,
    price,
    listPrice,
    isPriceVisible,
    isPriceUnknown,
    isApproximate,
  })
}
