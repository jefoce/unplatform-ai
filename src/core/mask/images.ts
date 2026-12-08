import { IMAGE_REFERENCE_MAX } from '../constants'
import type { MaskTransport } from './transport'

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
export function maskReservedSlots(transport: MaskTransport): number {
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
