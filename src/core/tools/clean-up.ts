import { z } from 'zod'

export const CLEAN_UP_ENGINES = ['fast', 'quality'] as const

const CustomCleanUpEngineSchema = z
  .object({
    custom: z.string().min(1),
  })
  .strict()

export const CleanUpEngineSchema = z.union([z.enum(CLEAN_UP_ENGINES), CustomCleanUpEngineSchema])

export const CleanUpMaskSchema = z.string().min(1)

type CleanUpEngine = z.infer<typeof CleanUpEngineSchema>

export interface CleanUpRequest {
  recordId: string
  fromVersionId?: string
  engine: CleanUpEngine
  mask: string
}
