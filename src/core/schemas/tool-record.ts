import { z } from 'zod'

import { MASK_LIMIT } from '../constants'
import { RECORD_KINDS } from '../feed/grid-item'
import { GradeSchema } from '../grade/grade'
import { MEDIA_KINDS } from '../media/media-types'
import { PROVIDER_KIND_IDS } from '../providers/types'
import { StoredToolInputsSchema } from '../tools/tool-inputs'
import { TOOL_DESTINATIONS, ToolOriginSchema } from '../tools/tool-origin'
import {
  TOOL_ENGINES,
  TOOL_OUTPUT_ROLES,
  TOOL_RECORD_OUTCOMES,
  TOOL_ROLES,
  TOOL_STATUSES,
  ToolErrorBodySchema,
} from '../tools/tool-types'
import { CustomEndpointPricingSchema, StoredCustomEndpointPricingSchema } from './custom-endpoint'
import { PRICE_SOURCES } from './generation-record'
import { storedEnum } from './stored-enum'

export const ToolRecordSourceSchema = z
  .object({
    recordKind: z.enum(RECORD_KINDS),
    recordId: z.string(),
    outputId: z.string().optional(),
  })
  .loose()

const StoredToolRecordSourceSchema = z
  .object({
    recordKind: storedEnum(RECORD_KINDS),
    recordId: z.string(),
    outputId: z.string().optional(),
  })
  .loose()

export type ToolRecordSource = z.infer<typeof StoredToolRecordSourceSchema>

export const ToolUploadSourceSchema = z
  .object({
    uploadId: z.string(),
  })
  .loose()

export type ToolUploadSource = z.infer<typeof ToolUploadSourceSchema>

export const ToolSourceSchema = z.union([ToolRecordSourceSchema, ToolUploadSourceSchema])

const StoredToolSourceSchema = z.union([StoredToolRecordSourceSchema, ToolUploadSourceSchema])

export type ToolSource = z.infer<typeof StoredToolSourceSchema>

export type ToolSourceInput = z.infer<typeof ToolSourceSchema>

/**
 * Strict source for a write body, rejecting a stored enum this version lacks.
 */
export function toolSourceForCreate(source: ToolSource): ToolSourceInput {
  return ToolSourceSchema.parse(source)
}

const ToolRecordOutputSchema = z
  .object({
    index: z.number().int().min(0),
    kind: storedEnum(MEDIA_KINDS),
    file: z.string(),
    role: storedEnum(TOOL_OUTPUT_ROLES),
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

const StoredToolBindingSchema = z
  .object({
    provider: storedEnum(PROVIDER_KIND_IDS),
    endpointId: z.string().nullable(),
    modelId: z.string(),
    pricing: StoredCustomEndpointPricingSchema,
  })
  .loose()

export type ToolBinding = z.infer<typeof StoredToolBindingSchema>

export type ToolBindingInput = z.infer<typeof ToolBindingSchema>

/**
 * Strict binding for a write body, rejecting a stored pricing enum this version lacks.
 */
export function toolBindingForCreate(binding: ToolBinding): ToolBindingInput {
  return ToolBindingSchema.parse(binding)
}

export const ToolCostSchema = z
  .object({
    currency: z.literal('USD'),
    estimatedUsd: z.number().nullable(),
    actualUsd: z.number().nullable(),
    priceSource: storedEnum(PRICE_SOURCES),
  })
  .loose()

export type ToolCost = z.infer<typeof ToolCostSchema>

export const ToolOptionsSchema = z.record(z.string(), z.union([z.string(), z.number()]))

export const ToolRecordSchema = z
  .object({
    id: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    role: storedEnum(TOOL_ROLES),
    engine: storedEnum(TOOL_ENGINES),
    source: StoredToolSourceSchema,
    origin: ToolOriginSchema.optional(),
    destination: storedEnum(TOOL_DESTINATIONS).optional(),
    fromVersionId: z.uuid().nullable().optional(),
    inputs: StoredToolInputsSchema,
    grade: GradeSchema.optional(),
    toolOptions: ToolOptionsSchema.optional(),
    masks: z.array(z.string().min(1)).max(MASK_LIMIT).optional(),
    binding: StoredToolBindingSchema.optional(),
    status: storedEnum(TOOL_STATUSES),
    waitingFor: z.string().optional(),
    queuePosition: z.number().int().min(0).optional(),
    progress: z.number().min(0).max(100).optional(),
    etaSeconds: z.number().min(0).optional(),
    startedAt: z.string().optional(),
    error: z.union([z.string(), ToolErrorBodySchema]).optional(),
    cost: ToolCostSchema,
    outputs: z.array(ToolRecordOutputSchema),
    outcome: storedEnum(TOOL_RECORD_OUTCOMES).optional(),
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
