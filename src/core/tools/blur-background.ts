import { isNil } from 'lodash-es'
import { z } from 'zod'

import { BLUR_PREVIEW_MAX_SIDE_PX } from '../constants'

export const BlurStrengthSchema = z.number().min(0).max(100)

/**
 * Sharp depth plane from nearest (0) to farthest (100). Absent means Auto.
 */
export const BlurFocusSchema = z.number().min(0).max(100)

export interface BlurBackgroundRequest {
  strength: number
  focus?: number
}

export const BlurPreviewRequestSchema = z
  .object({
    recordId: z.uuid().optional(),
    versionId: z.uuid().nullable().optional(),
    uploadId: z.uuid().optional(),
    strength: BlurStrengthSchema,
    focus: BlurFocusSchema.optional(),
    maxSide: z
      .number()
      .int()
      .positive()
      .max(BLUR_PREVIEW_MAX_SIDE_PX)
      .default(BLUR_PREVIEW_MAX_SIDE_PX),
  })
  .strict()
  .refine(
    (request) => {
      return isNil(request.recordId) !== isNil(request.uploadId)
    },
    { message: 'Provide a record or an upload' },
  )

export type BlurPreviewRequest = z.infer<typeof BlurPreviewRequestSchema>

/**
 * Preview image and its optional focus contour, both data URLs.
 */
export interface BlurPreviewResponse {
  image: string
  band?: string
  depth?: string
  focusDepth?: number
}
