import 'server-only'

import { type UpaiModel, UpaiModelListSchema, type UpaiSkippedModel } from '@/core/protocol/upai'

export interface ParsedUpaiModelList {
  data: readonly UpaiModel[]
  skipped: readonly UpaiSkippedModel[]
}

/** Logs the id and zod issue of every model the schema dropped. */
export function logSkippedUpaiModels(skipped: readonly UpaiSkippedModel[]): void {
  for (const item of skipped) {
    console.warn(`[upai] skipped model ${item.id}: ${item.reason}`)
  }
}

/** Parses a model list envelope, logging every dropped model. Null on a bad envelope. */
export function parseUpaiModelList(payload: unknown): ParsedUpaiModelList | null {
  const parsed = UpaiModelListSchema.safeParse(payload)

  if (!parsed.success) {
    return null
  }

  logSkippedUpaiModels(parsed.data.skipped)

  return { data: parsed.data.data, skipped: parsed.data.skipped }
}
