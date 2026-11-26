import { z } from 'zod'

export const UpaiMasksSchema = z
  .object({
    max: z.number().int().min(0),
    required: z.boolean().default(false),
    prompts: z.boolean().default(false),
    areas: z.boolean().default(false),
    max_prompt_chars: z.number().int().min(0).default(0),
  })
  .loose()
