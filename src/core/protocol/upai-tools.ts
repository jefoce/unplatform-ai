import { z } from 'zod'

export const UPAI_TOOL_OPTION_KINDS = ['number', 'choice'] as const

export const UpaiToolOptionSchema = z
  .object({
    name: z.string(),
    kind: z.enum(UPAI_TOOL_OPTION_KINDS),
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
  .object({ label: z.string(), description: z.string() })
  .loose()

export type UpaiRestoreLabel = z.infer<typeof UpaiRestoreLabelSchema>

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

export const UpaiToolOptionValueSchema = z.union([z.string(), z.number()])

export type UpaiToolOptionValue = z.infer<typeof UpaiToolOptionValueSchema>

/**
 * One job request, as the create endpoints accept it.
 * Tool models add `tool_options` beside the generation fields.
 */
export const UpaiCreateJobRequestSchema = z
  .object({
    model: z.string(),
    prompt: z.string().optional(),
    input_references: z.array(z.unknown()).optional(),
    masks: z.array(z.unknown()).optional(),
    tool_options: z.record(z.string(), UpaiToolOptionValueSchema).optional(),
  })
  .loose()

export type UpaiCreateJobRequest = z.infer<typeof UpaiCreateJobRequestSchema>
