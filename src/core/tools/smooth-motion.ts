import { z } from 'zod'

export const SMOOTH_MOTION_MODES = ['2x', '4x', 'slow'] as const

export const SmoothMotionModeSchema = z.enum(SMOOTH_MOTION_MODES)

export const SmoothMotionRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    mode: SmoothMotionModeSchema,
  })
  .strict()

export type SmoothMotionRequest = z.infer<typeof SmoothMotionRequestSchema>
