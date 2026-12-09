import { SWR_DEDUPE_MS } from '@/core/constants'

/**
 * Shared SWR defaults.
 * One dedupe window keeps a cold boot from fetching the same URL per consumer.
 */
export const SWR_DEFAULTS = {
  dedupingInterval: SWR_DEDUPE_MS,
} as const
