import { z } from 'zod'

import { ToolInputsSchema } from '../tools/tool-inputs'
import { TOOL_ENGINES, TOOL_ROLES } from '../tools/tool-types'

/**
 * Tool settings a finished item keeps, the live tool record is gone by then.
 * Additive optional metadata, old records parse without it.
 */
export const ToolItemMetaSchema = z.object({
  role: z.enum(TOOL_ROLES),
  engine: z.enum(TOOL_ENGINES),
  label: z.string(),
  modelId: z.string().nullable().optional(),
  endpointId: z.string().nullable().optional(),
  inputs: ToolInputsSchema,
  sourceTitle: z.string().nullable().optional(),
  sourceVersionNumber: z.number().int().min(1).nullable().optional(),
  sourceUploadId: z.string().nullable().optional(),
  fps: z.number().nullable().optional(),
})

export type ToolItemMeta = z.infer<typeof ToolItemMetaSchema>
