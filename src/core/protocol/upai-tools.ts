import { z } from 'zod'

const UPAI_TOOL_OPTION_KINDS = ['number', 'choice'] as const

export const UpaiToolOptionSchema = z
  .object({
    name: z.string().default(''),
    kind: z.enum(UPAI_TOOL_OPTION_KINDS).default('number'),
    label: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
    default: z.union([z.string(), z.number(), z.boolean()]).optional(),
    choices: z.array(z.string()).optional(),
  })
  .loose()

export type UpaiToolOption = z.infer<typeof UpaiToolOptionSchema>

export const UpaiRestoreLabelSchema = z
  .object({ label: z.string(), description: z.string().optional() })
  .loose()

export type UpaiRestoreLabel = z.infer<typeof UpaiRestoreLabelSchema>

export const UpaiRequestMaskSchema = z
  .object({
    index: z.number().int().min(1).max(8),
    url: z.string(),
    image_index: z.number().int().min(1).max(4).optional(),
    prompt: z.string().min(1).max(500).optional(),
    ref_index: z.number().int().min(2).optional(),
  })
  .loose()

export type UpaiRequestMask = z.infer<typeof UpaiRequestMaskSchema>

export const UpaiJobOutputSchema = z
  .object({
    index: z.number().int().min(0),
    url: z.string(),
    media_type: z.string(),
    role: z.string().optional(),
    fps: z.number().optional(),
  })
  .loose()

export type UpaiJobOutput = z.infer<typeof UpaiJobOutputSchema>

const UpaiToolOptionValueSchema = z.union([z.string(), z.number()])

/**
 * One job request, as the create endpoints accept it.
 * Tool models add `tool_options` beside the generation fields.
 */
export const UpaiCreateJobRequestSchema = z
  .object({
    model: z.string().optional(),
    prompt: z.string().optional(),
    input_references: z.array(z.unknown()).optional(),
    masks: z.array(UpaiRequestMaskSchema).optional(),
    tool_options: z.record(z.string(), UpaiToolOptionValueSchema).optional(),
  })
  .loose()

export type UpaiCreateJobRequest = z.infer<typeof UpaiCreateJobRequestSchema>
