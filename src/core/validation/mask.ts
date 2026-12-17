import { isEmpty, isNil } from 'lodash-es'

import { IMAGE_REFERENCE_MAX } from '../constants'
import { canTakeMask, maskImageCount, maskTransportForPreset } from '../mask/images'
import type { MaskTransport } from '../mask/transport'
import type { ImagePreset } from '../presets/image/types'
import type { ImageGenerationInput } from '../schemas/image-record'

export const MASK_DISABLED_REASON = "This model can't use masks"

const MASK_TRANSPORT_CHANGED = 'The mask transport changed. Reload the mask and try again.'
const MASK_FILES_MISSING = 'The mask files are missing. Reopen the mask and try again.'

interface CountProblemParams {
  preset: ImagePreset
  input: ImageGenerationInput
  transport: MaskTransport
}

function countProblem(params: CountProblemParams): string | null {
  const { preset, input, transport } = params
  const referenceMax = Math.min(preset.referenceMax, IMAGE_REFERENCE_MAX)
  const refCount = input.references.length + (input.maskRefIds?.length ?? 0)
  const count = maskImageCount({ transport, refCount, referenceMax })

  if (count.isAllowed) {
    return null
  }

  return count.reason ?? 'Too many references for a mask.'
}

interface AreaProblemParams {
  preset: ImagePreset
  transport: MaskTransport
  areaCount: number
}

function areaProblem(params: AreaProblemParams): string | null {
  const { preset, transport, areaCount } = params
  const maskMax = preset.maskMax ?? 0

  if (transport !== 'native-areas' || areaCount <= maskMax) {
    return null
  }

  return `This model takes ${String(maskMax)} mask areas or fewer.`
}

interface ValidateMaskInputParams {
  preset: ImagePreset
  input: ImageGenerationInput
}

function filesProblem(input: ImageGenerationInput): string | null {
  if (isEmpty(input.masks) || isNil(input.maskMode)) {
    return MASK_FILES_MISSING
  }

  return null
}

/**
 * Why a mask input cannot run on this preset, null when it can.
 * The route recomputes the transport instead of trusting the client.
 */
export function validateMaskInput(params: ValidateMaskInputParams): string | null {
  const { preset, input } = params

  if (isNil(input.maskPrimaryImageId)) {
    return null
  }

  const files = filesProblem(input)

  if (!isNil(files)) {
    return files
  }

  if (!canTakeMask(preset)) {
    return MASK_DISABLED_REASON
  }

  const areaCount = input.maskMode?.regions.length ?? 0
  const transport = maskTransportForPreset(preset, areaCount)
  const stored = input.maskMode?.transport

  if (!isNil(stored) && stored !== transport) {
    return MASK_TRANSPORT_CHANGED
  }

  const count = countProblem({ preset, input, transport })

  if (!isNil(count)) {
    return count
  }

  return areaProblem({ preset, transport, areaCount })
}
