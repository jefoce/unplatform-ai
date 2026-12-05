import { z } from 'zod'

export const MASK_CAPABILITY_TOOLS = [
  'brush',
  'segment',
  'ellipse',
  'rect',
  'eraser',
  'invert',
  'refine',
] as const

export type MaskCapabilityTool = (typeof MASK_CAPABILITY_TOOLS)[number]

export const MASK_TOOLS_FEATURE = 'mask_tools.v1'

export const UpaiMasksSchema = z
  .object({
    max: z.number().int().min(0),
    required: z.boolean().default(false),
    prompts: z.boolean().default(false),
    areas: z.boolean().default(false),
    max_prompt_chars: z.number().int().min(0).default(0),
    tools: z.array(z.enum(MASK_CAPABILITY_TOOLS)).min(1).optional(),
  })
  .loose()
