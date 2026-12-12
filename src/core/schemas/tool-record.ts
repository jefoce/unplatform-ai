import { z } from 'zod'

import { MASK_LIMIT } from '../constants'
import { RECORD_KINDS } from '../feed/grid-item'
import { MEDIA_KINDS } from '../media/media-types'
import { PROVIDER_KIND_IDS } from '../providers/types'
import { ToolInputsSchema } from '../tools/tool-inputs'
import { TOOL_DESTINATIONS, ToolOriginSchema } from '../tools/tool-origin'
import {
  TOOL_ENGINES,
  TOOL_OUTPUT_ROLES,
  TOOL_RECORD_OUTCOMES,
  TOOL_ROLES,
  TOOL_STATUSES,
  ToolErrorBodySchema,
} from '../tools/tool-types'
import { CustomEndpointPricingSchema } from './custom-endpoint'
import { PRICE_SOURCES } from './generation-record'

export const ToolRecordSourceSchema = z
  .object({
    recordKind: z.enum(RECORD_KINDS),
    recordId: z.string(),
    outputId: z.string().optional(),
  })
  .loose()

export type ToolRecordSource = z.infer<typeof ToolRecordSourceSchema>

export const ToolUploadSourceSchema = z
  .object({
    uploadId: z.string(),
  })
  .loose()

export type ToolUploadSource = z.infer<typeof ToolUploadSourceSchema>

export const ToolSourceSchema = z.union([ToolRecordSourceSchema, ToolUploadSourceSchema])

export type ToolSource = z.infer<typeof ToolSourceSchema>

const ToolRecordOutputSchema = z
  .object({
    index: z.number().int().min(0),
    kind: z.enum(MEDIA_KINDS),
    file: z.string(),
    role: z.enum(TOOL_OUTPUT_ROLES),
    width: z.number().optional(),
    height: z.number().optional(),
    durationSec: z.number().optional(),
    fps: z.number().optional(),
    hasAlpha: z.boolean().optional(),
    epUsed: z.string().optional(),
  })
  .loose()

export type ToolRecordOutput = z.infer<typeof ToolRecordOutputSchema>

export const ToolBindingSchema = z
  .object({
    provider: z.enum(PROVIDER_KIND_IDS),
    endpointId: z.string().nullable(),
    modelId: z.string(),
    pricing: CustomEndpointPricingSchema,
  })
  .loose()

export type ToolBinding = z.infer<typeof ToolBindingSchema>

export const ToolCostSchema = z
  .object({
    currency: z.literal('USD'),
    estimatedUsd: z.number().nullable(),
    actualUsd: z.number().nullable(),
    priceSource: z.enum(PRICE_SOURCES),
  })
  .loose()

export type ToolCost = z.infer<typeof ToolCostSchema>

export const ToolOptionsSchema = z.record(z.string(), z.union([z.string(), z.number()]))

export const ToolRecordSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    role: z.enum(TOOL_ROLES),
    engine: z.enum(TOOL_ENGINES),
    source: ToolSourceSchema,
    origin: ToolOriginSchema.optional(),
    destination: z.enum(TOOL_DESTINATIONS).optional(),
    fromVersionId: z.uuid().nullable().optional(),
    inputs: ToolInputsSchema,
    toolOptions: ToolOptionsSchema.optional(),
    masks: z.array(z.string().min(1)).max(MASK_LIMIT).optional(),
    binding: ToolBindingSchema.optional(),
    status: z.enum(TOOL_STATUSES),
    waitingFor: z.string().optional(),
    queuePosition: z.number().int().min(0).optional(),
    progress: z.number().min(0).max(100).optional(),
    etaSeconds: z.number().min(0).optional(),
    startedAt: z.string().optional(),
    error: z.union([z.string(), ToolErrorBodySchema]).optional(),
    cost: ToolCostSchema,
    outputs: z.array(ToolRecordOutputSchema),
    outcome: z.enum(TOOL_RECORD_OUTCOMES).optional(),
    message: z.string().optional(),
    // Known values: app-closed, user, shutdown. Any other text passes through.
    reason: z.string().optional(),
    sessionId: z.string().optional(),
    savedAs: z.string().optional(),
  })
  .loose()

export type ToolRecord = z.infer<typeof ToolRecordSchema>

export function isRecordSource(source: ToolSource): source is ToolRecordSource {
  return 'recordKind' in source
}
