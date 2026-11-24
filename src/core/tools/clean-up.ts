import { z } from 'zod'

export const CLEAN_UP_ENGINES = ['fast', 'quality'] as const

const CustomCleanUpEngineSchema = z
  .object({
    custom: z.string().min(1),
  })
  .strict()

export const CleanUpRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    engine: z.union([z.enum(CLEAN_UP_ENGINES), CustomCleanUpEngineSchema]),
    mask: z.string().min(1),
  })
  .strict()

export type CleanUpRequest = z.infer<typeof CleanUpRequestSchema>
