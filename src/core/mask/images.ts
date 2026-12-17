import { IMAGE_REFERENCE_MAX } from '../constants'
import type { ImagePreset } from '../presets/image/types'
import { type MaskTransport, maskTransportFor } from './transport'

export interface MaskImageCountParams {
  transport: MaskTransport
  refCount: number
  referenceMax: number
}

export interface MaskImageCount {
  count: number
  isAllowed: boolean
  reason: string | null
}

interface MaskFreeReferenceSlotsParams {
  referenceMax: number
  transport: MaskTransport
}

const GUIDE_IMAGES = 2
const NATIVE_IMAGES = 1

/**
 * Slots a mask transport reserves: the source, plus a guide image when used.
 */
function maskReservedSlots(transport: MaskTransport): number {
  const reserved = transport === 'guide' ? GUIDE_IMAGES : NATIVE_IMAGES

  return reserved
}

/**
 * Free reference slots left after the transport reserve, under the shared cap.
 */
export function maskFreeReferenceSlots(params: MaskFreeReferenceSlotsParams): number {
  const { referenceMax, transport } = params
  const cap = Math.min(referenceMax, IMAGE_REFERENCE_MAX)

  return Math.max(0, cap - maskReservedSlots(transport))
}

/**
 * Image slots a transport needs: the source, the guide and every ref.
 * `refCount` counts the extra refs, not the source.
 */
export function maskImageCount(params: MaskImageCountParams): MaskImageCount {
  const { transport, refCount, referenceMax } = params

  const reserved = maskReservedSlots(transport)
  const count = reserved + refCount
  const isAllowed = count <= referenceMax

  if (isAllowed) {
    return { count, isAllowed, reason: null }
  }

  return {
    count,
    isAllowed,
    reason: `The mask needs ${count} image slots, the model allows ${referenceMax}.`,
  }
}

/**
 * A model takes a mask through a native mask, the API mask, or the guide
 * image, which needs the source and the guide slots.
 */
export function canTakeMask(preset: ImagePreset): boolean {
  const transport = maskTransportForPreset(preset, 0)

  if (transport !== 'guide') {
    return true
  }

  return Math.min(preset.referenceMax, IMAGE_REFERENCE_MAX) >= maskReservedSlots('guide')
}

/**
 * The one place that reads a preset's mask fields.
 * A native mask needs no reference slots, so it wins over the guide fallback.
 */
export function maskTransportForPreset(preset: ImagePreset, areaCount: number): MaskTransport {
  return maskTransportFor({
    maskMax: preset.maskMax,
    maskPrompts: preset.maskPrompts,
    apiTransport: preset.maskTransport,
    areaCount,
    hasMasksV2Feature: preset.maskPrompts,
  })
}

/**
 * Extra mask refs sit next to the primary image inside the same cap. A guide
 * image takes one more slot.
 */
export function imageMaskRefMax(preset: ImagePreset): number {
  if (!canTakeMask(preset)) {
    return 0
  }

  return maskFreeReferenceSlots({
    referenceMax: preset.referenceMax,
    transport: maskTransportForPreset(preset, 0),
  })
}

/**
 * Whether the ref picker inside the mask editor has a free area-ref slot.
 */
export function canTakeAreaRefs(preset: ImagePreset): boolean {
  return imageMaskRefMax(preset) > 0
}
