import { isNil, isString } from 'lodash-es'

import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import { errorTextOf } from '@/lib/submit-error'

import { isPriceReason } from '../generate/use-submit-gate'

export interface PanelErrorParams {
  validationError?: string
  providerReason: string | null
  priceReason: string | null
  submitError: ErrorIndicatorMessage | null
}

/**
 * Provider reason first: unreachable, missing, stale, then validation and
 * price.
 */
export function panelError(params: PanelErrorParams): ErrorIndicatorMessage | undefined {
  const { validationError, providerReason, priceReason, submitError } = params

  if (!isNil(providerReason)) {
    return providerReason
  }

  if (!isNil(validationError)) {
    return validationError
  }

  if (isPriceReason(priceReason)) {
    return priceReason ?? undefined
  }

  if (!isNil(submitError)) {
    return submitError
  }

  return undefined
}

export function errorTextForButton(error: ErrorIndicatorMessage | undefined): string | undefined {
  if (isNil(error)) {
    return undefined
  }

  if (isString(error)) {
    return error
  }

  return errorTextOf(error)
}
