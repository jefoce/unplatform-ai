import { z } from 'zod'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '../constants'

export const BlurStrengthSchema = z.number().min(0).max(100)

export interface BlurBackgroundRequest {
  recordId: string
  fromVersionId?: string
  strength: number
}

export const BlurPreviewRequestSchema = z
  .object({
    recordId: z.uuid(),
    versionId: z.uuid(),
    strength: BlurStrengthSchema,
    maxSide: z
      .number()
      .int()
      .positive()
      .max(BLUR_PREVIEW_MAX_SIDE_PX)
      .default(BLUR_PREVIEW_MAX_SIDE_PX),
  })
  .strict()

export type BlurPreviewRequest = z.infer<typeof BlurPreviewRequestSchema>
