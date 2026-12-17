import { z } from 'zod'

const MaskWorkerOkReplySchema = z.object({
  ok: z.literal(true),
  id: z.number(),
  mask: z.instanceof(ArrayBuffer),
})

const MaskWorkerErrorReplySchema = z.object({
  ok: z.literal(false),
  id: z.number(),
  error: z.string(),
})

export const MaskWorkerReplySchema = z.discriminatedUnion('ok', [
  MaskWorkerOkReplySchema,
  MaskWorkerErrorReplySchema,
])

export type MaskWorkerReply = z.infer<typeof MaskWorkerReplySchema>
