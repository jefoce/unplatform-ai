'use client'

import { useMemo } from 'react'
import { isNil } from 'lodash-es'

const PRICE_LOADING_REASON = 'Getting price'
const PRICE_UNAVAILABLE_REASON = 'Price unavailable'

export interface SubmitGateParams {
  isValid: boolean
  isReady: boolean
  isAtLimit: boolean
  isPriceLoading: boolean
  price: number | null
  isPriceUnknown?: boolean
  limitMessage?: string
}

export interface SubmitGate {
  canSubmit: boolean
  reason: string | null
}

/** True for the price reasons this gate reports. Invalid and provider reasons stay null. */
export function isPriceReason(reason: string | null): boolean {
  return reason === PRICE_LOADING_REASON || reason === PRICE_UNAVAILABLE_REASON
}

export function priceReasonOf(reason: string | null): string | null {
  if (!isPriceReason(reason)) {
    return null
  }

  return reason
}

function gateReason(params: SubmitGateParams): string | null {
  const { isValid, isReady, isAtLimit, isPriceLoading, price, isPriceUnknown, limitMessage } =
    params

  if (!isValid || !isReady) {
    return null
  }

  if (isAtLimit) {
    return limitMessage ?? null
  }

  if (isPriceLoading) {
    return PRICE_LOADING_REASON
  }

  if (isNil(price) && isPriceUnknown !== true) {
    return PRICE_UNAVAILABLE_REASON
  }

  return null
}

/**
 * One submit decision for the button, the keyboard and the submit action.
 */
export function useSubmitGate(params: SubmitGateParams): SubmitGate {
  const { isValid, isReady, isAtLimit, isPriceLoading, price, isPriceUnknown, limitMessage } =
    params

  return useMemo(() => {
    const isPriceAllowed = !isNil(price) || isPriceUnknown === true
    const canSubmit = isValid && isReady && !isAtLimit && !isPriceLoading && isPriceAllowed

    return {
      canSubmit,
      reason: gateReason({
        isValid,
        isReady,
        isAtLimit,
        isPriceLoading,
        price,
        isPriceUnknown,
        limitMessage,
      }),
    }
  }, [isAtLimit, isPriceLoading, isPriceUnknown, isReady, isValid, limitMessage, price])
}
