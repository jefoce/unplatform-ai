export const MASK_BLENDING_MODES = ['natural', 'simple'] as const

export type MaskBlending = (typeof MASK_BLENDING_MODES)[number]

export const MASK_BLENDING_DEFAULT: MaskBlending = 'natural'

export const MASK_BLENDING_LABELS: Record<MaskBlending, string> = {
  natural: 'Natural',
  simple: 'Simple',
}

/**
 * Blending of a draft or record that predates the choice.
 */
export function maskBlendingOf(blending: MaskBlending | undefined): MaskBlending {
  return blending ?? MASK_BLENDING_DEFAULT
}

export function knownMaskBlending(value: unknown): MaskBlending | undefined {
  if (value === 'natural' || value === 'simple') {
    return value
  }

  return undefined
}
