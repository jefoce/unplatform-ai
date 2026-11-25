import { z } from 'zod'

export const SMOOTH_MOTION_MODES = ['2x', '4x', 'slow'] as const

export const SmoothMotionModeSchema = z.enum(SMOOTH_MOTION_MODES)

type SmoothMotionMode = (typeof SMOOTH_MOTION_MODES)[number]

export interface SmoothMotionRequest {
  recordId: string
  fromVersionId?: string
  mode: SmoothMotionMode
}
