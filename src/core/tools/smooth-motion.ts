import { z } from 'zod'

export const SMOOTH_MOTION_MODES = ['2x', '4x', 'slow'] as const

export const SmoothMotionRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    mode: z.enum(SMOOTH_MOTION_MODES),
  })
  .strict()

export type SmoothMotionRequest = z.infer<typeof SmoothMotionRequestSchema>
