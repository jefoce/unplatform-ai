import { isNil, isString } from 'lodash-es'

import type { ErrorIndicatorMessage } from '@/features/shared/ErrorIndicatorRow'
import { errorTextOf } from '@/lib/submit-error'

export function errorTextForButton(error: ErrorIndicatorMessage | undefined): string | undefined {
  if (isNil(error)) {
    return undefined
  }

  if (isString(error)) {
    return error
  }

  return errorTextOf(error)
}
