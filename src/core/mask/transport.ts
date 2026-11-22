export const MASK_TRANSPORTS = ['native', 'guide'] as const

export type MaskTransport = (typeof MASK_TRANSPORTS)[number]
