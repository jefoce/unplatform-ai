import { z } from 'zod'

import { ToolSourceSchema } from '../schemas/tool-record'
import { CleanUpEngineSchema, CleanUpMaskSchema } from './clean-up'

export const CleanUpPreviewRequestSchema = z
  .object({
    source: ToolSourceSchema,
    base: z.string().min(1).optional(),
    mask: CleanUpMaskSchema,
    engine: CleanUpEngineSchema,
  })
  .strict()

export type CleanUpPreviewRequest = z.infer<typeof CleanUpPreviewRequestSchema>

export const CleanUpPreviewResponseSchema = z
  .object({
    workingToken: z.string().min(1),
    url: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
  })
  .strict()

export type CleanUpPreviewResponse = z.infer<typeof CleanUpPreviewResponseSchema>
