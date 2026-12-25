import { z } from 'zod'

import { HISTORY_BATCH_MAX } from '../constants'
import type { GenerationRecord, PriceSource } from '../schemas/generation-record'

/** One id a batch route could not act on, with the reason. */
export interface BatchSkip {
  id: string
  reason: 'not_found' | 'active' | 'not_ready'
}

export interface BatchResult {
  done: string[]
  skipped: BatchSkip[]
}

const BatchIdsSchema = z.array(z.uuid()).min(1).max(HISTORY_BATCH_MAX)

const FavoriteBatchSchema = z.object({
  action: z.literal('favorite'),
  ids: BatchIdsSchema,
  favorite: z.boolean(),
})

const DeleteBatchSchema = z.object({
  action: z.literal('delete'),
  ids: BatchIdsSchema,
  favorite: z.boolean().optional(),
})

export const GenerationBatchSchema = z.discriminatedUnion('action', [
  FavoriteBatchSchema,
  DeleteBatchSchema,
])

export type GenerationBatch = z.infer<typeof GenerationBatchSchema>

export type GenerationBatchBody =
  Omit<z.infer<typeof FavoriteBatchSchema>, 'ids'> | Omit<z.infer<typeof DeleteBatchSchema>, 'ids'>

export interface GenerationListResult {
  items: GenerationRecord[]
  nextCursor: string | null
  activeCount: number

  /** How many of them run or wait on this Mac. */
  localActiveCount?: number

  /**
   * Set when the cursor's seen records changed, so the feed reloads page 1.
   */
  isStale?: boolean
}

/** Server price for one draft, discounted and at list. Null when no quote exists. */
export interface GenerationEstimate {
  estimatedUsd: number | null
  listUsd: number | null
  pricePerSec: number | null
  priceSource: PriceSource
  discount: number
  referenceSeconds: number
  isApproximate: boolean
  isLearned: boolean

  /**
   * Why an approximate or unknown estimate cannot be exact.
   */
  reason?: string | null
}

/**
 * Answer to a retry whose price is no longer the one the user agreed to.
 */
export const PRICE_CHANGED_STATUS = 412

export const EditRetryBodySchema = z.object({ expectedUsd: z.number().min(0) })

export type EditRetryBody = z.infer<typeof EditRetryBodySchema>
