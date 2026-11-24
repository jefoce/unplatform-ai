import { z } from 'zod'

export const RESTORE_KINDS = ['faces', 'denoise', 'colorize'] as const

export const RestoreRequestSchema = z
  .object({
    recordId: z.uuid(),
    fromVersionId: z.uuid().optional(),
    kind: z.enum(RESTORE_KINDS),
  })
  .strict()

export type RestoreRequest = z.infer<typeof RestoreRequestSchema>
