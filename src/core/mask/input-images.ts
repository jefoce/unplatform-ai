import { isNil, uniq } from 'lodash-es'

import type { ImagePreset } from '../presets/image/types'
import type { ImageGenerationInput } from '../schemas/image-record'
import { maskFreeReferenceSlots } from './images'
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
  const stored = input.maskMode?.transport

  if (!isNil(stored) && stored !== 'unknown') {
    return stored
  }

  const { maskMax, maskPrompts: hasMaskPrompts, maskTransport } = preset
  const areaCount = input.maskMode?.regions.length ?? 0

  return maskTransportFor({
    maskMax,
    maskPrompts: hasMaskPrompts,
    apiTransport: maskTransport,
    // The upai 1 protocol has no per-area flag. Our mask wire carries the
    // prompt per mask, so a model that declares mask prompts speaks it.
    hasMasksV2Feature: hasMaskPrompts,
    areaCount,
  })
}

export function maskReferenceIdsOf(input: ImageGenerationInput, preset: ImagePreset): string[] {
  const primaryId = input.maskPrimaryImageId

  if (isNil(primaryId)) {
    return input.references
  }

  const extras = [...input.references, ...(input.maskRefIds ?? [])]
  const transport = maskTransportOf({ preset, input })
  const limit = maskFreeReferenceSlots({ referenceMax: preset.referenceMax, transport })

  return uniq([primaryId, ...extras.slice(0, limit)])
}

interface MaskInputImageCountParams {
  preset: ImagePreset
  input: ImageGenerationInput
}

/**
 * One image the built request carries, in body order.
 */
export interface MaskSentImage {
  role: 'source' | 'guide' | 'mask' | 'reference'
  refId: string | null
}

/**
 * Images the built request carries: the prefilled source, the guide or mask
 * images, then the extra refs. The request builder and the price both read this.
 */
export function maskSentImages(params: MaskInputImageCountParams): MaskSentImage[] {
  const { preset, input } = params
  const primaryId = input.maskPrimaryImageId
  const referenceIds = maskReferenceIdsOf(input, preset)

  if (isNil(primaryId)) {
    return referenceIds.map((refId) => {
      return { role: 'reference', refId }
    })
  }

  const references = referenceIds
    .filter((refId) => {
      return refId !== primaryId
    })
    .map((refId): MaskSentImage => {
      return { role: 'reference', refId }
    })

  const source: MaskSentImage = { role: 'source', refId: primaryId }
  const transport = maskTransportOf({ preset, input })

  if (transport === 'guide') {
    return [source, { role: 'guide', refId: null }, ...references]
  }

  if (transport === 'native-union') {
    return [source, { role: 'mask', refId: null }, ...references]
  }

  const masks = (input.maskMode?.regions ?? []).map((): MaskSentImage => {
    return { role: 'mask', refId: null }
  })

  return [source, ...masks, ...references]
}

/**
 * Count of images the built request carries. The price of input images uses this.
 */
export function maskInputImageCount(params: MaskInputImageCountParams): number {
  return maskSentImages(params).length
}
