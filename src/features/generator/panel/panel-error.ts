import { isNil, isString } from 'lodash-es'

import { EDIT_NEEDS_CLIP } from '@/core/validation/video-edit'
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

interface ClipErrors {
  framesError: string | null
  clipLimitError: string | null
}

/**
 * Clip problems, or the storage one that blocks every clip. An empty slot needs no text.
 */
export function clipErrorOf(draft: ClipErrors): string | null {
  if (draft.framesError === EDIT_NEEDS_CLIP) {
    return draft.clipLimitError
  }

  return draft.framesError ?? draft.clipLimitError
}
