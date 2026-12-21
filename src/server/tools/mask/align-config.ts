import 'server-only'

export interface ModelAlignment {
  shiftX: number
  shiftY: number
  scale: number
}

export const ALIGN_MAX_SHIFT_PX = 4

export const ALIGN_MAX_SCALE_DELTA = 0.02

export const ALIGN_IDENTITY_SHIFT_PX = 0.25

export const ALIGN_IDENTITY_SCALE_DELTA = 0.001

export const ALIGN_DOWNSCALE_SIDE = 256

export const ALIGN_SAMPLE_LIMIT = 12000

export const ALIGN_MIN_CORRELATION = 0.5

export const IDENTITY_ALIGNMENT: ModelAlignment = { shiftX: 0, shiftY: 0, scale: 1 }

export function isNearIdentityAlignment(alignment: ModelAlignment): boolean {
  return (
    Math.abs(alignment.shiftX) <= ALIGN_IDENTITY_SHIFT_PX &&
    Math.abs(alignment.shiftY) <= ALIGN_IDENTITY_SHIFT_PX &&
    Math.abs(alignment.scale - 1) <= ALIGN_IDENTITY_SCALE_DELTA
  )
}
