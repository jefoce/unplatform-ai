import { z } from 'zod'

import { TOOL_KINDS } from './tool-kind'

export const TOOL_DESTINATIONS = ['version', 'new-item'] as const

export type ToolDestination = (typeof TOOL_DESTINATIONS)[number]

const ToolUploadRefSchema = z.object({
  kind: z.literal('upload'),
  uploadId: z.string().min(1),
})

const ToolRecordRefSchema = z.object({
  kind: z.literal('record'),
  recordId: z.string().min(1),
  versionId: z.string().min(1),
})

/**
 * Where a tool run reads its media from.
 */
export const ToolRecordSourceSchema = z.discriminatedUnion('kind', [
  ToolUploadRefSchema,
  ToolRecordRefSchema,
])

export type ToolRecordSource = z.infer<typeof ToolRecordSourceSchema>

/**
 * How a tool run reached the panel, kept for the picker trace.
 */
export const ToolOriginSchema = z.object({
  kind: z.literal('tool'),
  tool: z.enum(TOOL_KINDS),
  options: z.record(z.string(), z.union([z.string(), z.number()])),
})

export type ToolOrigin = z.infer<typeof ToolOriginSchema>
