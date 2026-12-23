export const MASK_BLEND_METHODS = ['border', 'multi-band', 'poisson', 'feather'] as const

export type MaskBlendMethod = (typeof MASK_BLEND_METHODS)[number]

/**
 * Blend token for old stored reports that carry no blend field.
 */
export const MASK_BLEND_METHOD: MaskBlendMethod = 'poisson'
