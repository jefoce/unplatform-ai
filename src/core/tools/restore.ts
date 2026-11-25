import { z } from 'zod'

export const RESTORE_KINDS = ['faces', 'denoise', 'colorize'] as const

export const RestoreKindSchema = z.enum(RESTORE_KINDS)

export const RestoreRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    kind: RestoreKindSchema,
  })
  .strict()

export type RestoreRequest = z.infer<typeof RestoreRequestSchema>
