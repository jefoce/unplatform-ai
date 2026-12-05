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

const GUIDE_IMAGES = 2
const NATIVE_IMAGES = 1

/**
 * Image slots a transport needs: the source, the guide and every ref.
 * `refCount` counts the extra refs, not the source.
 */
export function maskImageCount(params: MaskImageCountParams): MaskImageCount {
  const { transport, refCount, referenceMax } = params

  const reserved = transport === 'guide' ? GUIDE_IMAGES : NATIVE_IMAGES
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
