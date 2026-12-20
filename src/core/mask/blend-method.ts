export const MASK_BLEND_METHODS = ['multi-band', 'poisson', 'feather'] as const

export type MaskBlendMethod = (typeof MASK_BLEND_METHODS)[number]

/**
 * Band blend the production composite uses, chosen on a 2K image by speed
 * and the seam metric.
 */
export const MASK_BLEND_METHOD: MaskBlendMethod = 'poisson'
