import { isNil, uniq } from 'lodash-es'

import type { MaskDoc } from '@/core/mask/areas'

import { maskRefIdsOf } from './mask-doc'
import { currentImagePreset, maskCardWarning } from './preset'

interface MaskCardStateParams {
  maskDoc: MaskDoc | null
  presetId: string
}

export interface MaskCardState {
  linkedRefIds: string[]
  maskWarning: string | null
}

/**
 * Linked refs and the warning shown on the mask card.
 */
export function maskCardState(params: MaskCardStateParams): MaskCardState {
  const { maskDoc, presetId } = params

  let areaCount = 0

  if (!isNil(maskDoc)) {
    areaCount = maskDoc.areas.length
  }

  return {
    linkedRefIds: uniq(maskRefIdsOf(maskDoc)),
    maskWarning: maskCardWarning(currentImagePreset(presetId), areaCount),
  }
}
