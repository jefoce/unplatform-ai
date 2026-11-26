import { z } from 'zod'

import { MEDIA_KINDS } from '../media/media-types'
import { ToolBindingSchema, ToolOptionsSchema, ToolSourceSchema } from '../schemas/tool-record'
import { SegmentToolInputSchema, ToolInputsSchema } from '../tools/tool-inputs'
import {
  type LowMemoryBody,
  LowMemoryBodySchema,
  type ModelMissingBody,
  ModelMissingBodySchema,
  TOOL_ENGINES,
  TOOL_ROLES,
  type ToolErrorBody,
  ToolErrorBodySchema,
  type ToolMissingModel,
  ToolMissingModelSchema,
} from '../tools/tool-types'

export { LowMemoryBodySchema, ModelMissingBodySchema, ToolErrorBodySchema, ToolMissingModelSchema }

export type { LowMemoryBody, ModelMissingBody, ToolErrorBody, ToolMissingModel }

export const ToolCreateSchema = z
  .object({
    role: z.enum(TOOL_ROLES),
    engine: z.enum(TOOL_ENGINES),
    source: ToolSourceSchema,
    fromVersionId: z.uuid().nullable(),
    inputs: ToolInputsSchema,
    toolOptions: ToolOptionsSchema.optional(),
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
