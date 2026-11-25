import { z } from 'zod'

export const CLEAN_UP_ENGINES = ['fast', 'quality'] as const

const CustomCleanUpEngineSchema = z
  .object({
    custom: z.string().min(1),
  })
  .strict()

export const CleanUpEngineSchema = z.union([z.enum(CLEAN_UP_ENGINES), CustomCleanUpEngineSchema])

export const CleanUpMaskSchema = z.string().min(1)

export const CleanUpRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    engine: CleanUpEngineSchema,
    mask: CleanUpMaskSchema,
  })
  .strict()

export type CleanUpRequest = z.infer<typeof CleanUpRequestSchema>
