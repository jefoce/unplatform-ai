import { isNil } from 'lodash-es'

import type { MaskModelSwitch } from '@/features/shared/mask-editor-request'
import { referenceLimitText, referenceNoneText } from '@/features/shared/reference-text'

interface MaskRefLimitReasonParams {
  count: number
  max: number
  modelSwitch: MaskModelSwitch | null
}

/**
 * Why another mask reference cannot be added, null when it can.
 * Never builds an "up to 0" message.
 */
export function maskRefLimitReason(params: MaskRefLimitReasonParams): string | null {
  const { count, max, modelSwitch } = params

  if (!isNil(modelSwitch)) {
    return modelSwitch.reason
  }

  if (max <= 0) {
    return referenceNoneText('image', true)
  }

  if (count >= max) {
    return referenceLimitText(max)
  }

  return null
}
