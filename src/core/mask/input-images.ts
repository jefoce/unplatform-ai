import { isNil, uniq } from 'lodash-es'

import type { ImagePreset } from '../presets/image/types'
import type { ImageGenerationInput } from '../schemas/image-record'
import { type MaskTransport, maskTransportFor } from './transport'

interface MaskTransportOfParams {
  preset: ImagePreset
  input: ImageGenerationInput
}

/**
 * The mask transport a record runs with, honoring the stored decision.
 */
export function maskTransportOf(params: MaskTransportOfParams): MaskTransport {
  const { preset, input } = params
  const { maskMax, maskPrompts: hasMaskPrompts, maskTransport } = preset
  const areaCount = input.maskMode?.regions.length ?? 0

  return (
    input.maskMode?.transport ??
    maskTransportFor({
      maskMax,
      maskPrompts: hasMaskPrompts,
      apiTransport: maskTransport,
      // The upai 1 protocol has no per-area flag. Our mask wire carries the
      // prompt per mask, so a model that declares mask prompts speaks it.
      hasMasksV2Feature: hasMaskPrompts,
      areaCount,
    })
  )
}

export function maskReferenceIdsOf(input: ImageGenerationInput, preset: ImagePreset): string[] {
  const primaryId = input.maskPrimaryImageId

  if (isNil(primaryId)) {
    return input.references
  }

  const extras = [...input.references, ...(input.maskRefIds ?? [])]

  if (maskTransportOf({ preset, input }) === 'guide') {
    // The guide takes one reference slot right after the source.
    const limit = Math.max(0, preset.referenceMax - 2)

    return uniq([primaryId, ...extras.slice(0, limit)])
  }

  const limit = Math.max(0, preset.referenceMax - 1)

  return uniq([primaryId, ...extras.slice(0, limit)])
}

interface MaskInputImageCountParams {
  preset: ImagePreset
  input: ImageGenerationInput
}

/**
 * Images the built request carries: references, the guide or mask images,
 * and the area refs. The price of input images is read from this count.
 */
export function maskInputImageCount(params: MaskInputImageCountParams): number {
  const { preset, input } = params
  const referenceCount = maskReferenceIdsOf(input, preset).length

  if (isNil(input.maskPrimaryImageId)) {
    return referenceCount
  }

  const transport = maskTransportOf({ preset, input })

  if (transport === 'guide') {
    return referenceCount + 1
  }

  if (transport === 'native-union') {
    return referenceCount + 1
  }

  return referenceCount + (input.maskMode?.regions.length ?? 0)
}
