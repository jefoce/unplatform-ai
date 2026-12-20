export const MASK_BLEND_METHODS = ['multi-band', 'poisson', 'feather'] as const

export type MaskBlendMethod = (typeof MASK_BLEND_METHODS)[number]

/**
 * Band blend the production composite uses. With the wider smoothstep band
 * Poisson beat multi-band on both user records: FLUX 2576 px took 300 ms vs
 * 361 ms with seam 0.30 vs 1.96, GPT 1024 px took 58 ms vs 109 ms with seam
 * 5.68 vs 6.10.
 */
export const MASK_BLEND_METHOD: MaskBlendMethod = 'poisson'
