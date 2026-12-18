import { z } from 'zod'

import { storedEnum } from '../schemas/stored-enum'

export const SMOOTH_MOTION_MODES = ['2x', '4x', 'slow'] as const

export const SmoothMotionModeSchema = z.enum(SMOOTH_MOTION_MODES)

export const StoredSmoothMotionModeSchema = storedEnum(SMOOTH_MOTION_MODES)

export type SmoothMotionMode = (typeof SMOOTH_MOTION_MODES)[number]

export interface SmoothMotionRequest {
  mode: SmoothMotionMode
}
