import { z } from 'zod'

/**
 * Source record and version a run writes its result into.
 * The run's own record stays for billing but never becomes a History card.
 */
export const AttachedToSchema = z.object({
  recordId: z.string().min(1),
  versionId: z.string().min(1),
})

export type AttachedTo = z.infer<typeof AttachedToSchema>
