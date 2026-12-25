import 'server-only'

import { z } from 'zod'

const ReadySchema = z.object({ type: z.literal('ready') })
const CheckedSchema = z.object({ type: z.literal('checked') })
const LoadedSchema = z.object({ type: z.literal('loaded') })

const ProgressSchema = z.object({
  type: z.literal('progress'),
  id: z.string(),
  step: z.number().int(),
  total: z.number().int().positive(),
})

const DoneSchema = z.object({ type: z.literal('done'), id: z.string(), peakBytes: z.number() })

const ErrorSchema = z.object({
  type: z.literal('error'),
  id: z.string().nullable(),
  message: z.string(),
})

const WorkerMessageSchema = z.discriminatedUnion('type', [
  ReadySchema,
  CheckedSchema,
  LoadedSchema,
  ProgressSchema,
  DoneSchema,
  ErrorSchema,
])

export type WorkerMessage = z.infer<typeof WorkerMessageSchema>

/** One line from the worker. Null for anything else a library printed. */
export function parseMessage(line: string): WorkerMessage | null {
  try {
    return WorkerMessageSchema.safeParse(JSON.parse(line)).data ?? null
  } catch {
    return null
  }
}
