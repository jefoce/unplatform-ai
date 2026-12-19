import { isNil } from 'lodash-es'
import { z } from 'zod'

import { ToolSourceSchema } from '../schemas/tool-record'
import { CLEAN_UP_ENGINES, CleanUpEngineSchema } from './clean-up'

export const CleanUpPreviewRequestSchema = z
  .object({
    source: ToolSourceSchema,
    base: z.string().min(1).optional(),
    maskId: z.uuid(),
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

export const CleanUpApplyRequestSchema = z
  .object({
    workingToken: z.string().min(1),
    engine: z.enum(CLEAN_UP_ENGINES).optional(),
  })
  .strict()

export type CleanUpApplyRequest = z.infer<typeof CleanUpApplyRequestSchema>

export const CleanUpApplyResponseSchema = z
  .object({
    versionId: z.string().min(1).optional(),
    recordId: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (response) => {
      return !isNil(response.versionId) || !isNil(response.recordId)
    },
    { message: 'Provide versionId or recordId' },
  )

export type CleanUpApplyResponse = z.infer<typeof CleanUpApplyResponseSchema>

export const CleanUpCancelRequestSchema = z
  .object({
    workingToken: z.string().min(1).optional(),
  })
  .strict()

export type CleanUpCancelRequest = z.infer<typeof CleanUpCancelRequestSchema>
