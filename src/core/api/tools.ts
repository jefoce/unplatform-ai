import { z } from 'zod'

import { MEDIA_KINDS } from '../media/media-types'
import { ToolBindingSchema, ToolSourceSchema } from '../schemas/tool-record'
import { SegmentToolInputSchema, ToolInputsSchema } from '../tools/tool-inputs'
import { TOOL_ENGINES, TOOL_ROLES } from '../tools/tool-types'

export const ToolCreateSchema = z
  .object({
    role: z.enum(TOOL_ROLES),
    engine: z.enum(TOOL_ENGINES),
    source: ToolSourceSchema,
    fromVersionId: z.uuid().nullable(),
    inputs: ToolInputsSchema,
    binding: ToolBindingSchema.optional(),
    sessionId: z.string().optional(),
  })
  .strict()

export type ToolCreateBody = z.infer<typeof ToolCreateSchema>

export const ToolAvailableQuerySchema = z.object({
  role: z.enum(TOOL_ROLES).optional(),
  kind: z.enum(MEDIA_KINDS).optional(),
})

export type ToolAvailableQuery = z.infer<typeof ToolAvailableQuerySchema>

export const ToolSegmentSchema = z
  .object({
    source: ToolSourceSchema,
    inputs: SegmentToolInputSchema,
  })
  .strict()

export type ToolSegmentBody = z.infer<typeof ToolSegmentSchema>

export const ToolSegmentResultSchema = z.object({ mask: z.string(), score: z.number() })

export type ToolSegmentResult = z.infer<typeof ToolSegmentResultSchema>

export interface SaveMaskSetResult {
  maskRefs: string[]
}

export interface CleanUpResult {
  versionId: string
}

export const MaskRunSchema = z
  .object({
    recordId: z.uuid(),
    versionId: z.uuid().nullable(),
    endpointId: z.string().min(1),
    modelId: z.string().min(1),
    prompt: z.string().max(2000),
  })
  .strict()
