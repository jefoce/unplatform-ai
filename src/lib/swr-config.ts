/**
 * Debounce window shared by every SWR key.
 * A cold boot then fetches each URL once.
 */
export const SWR_DEDUPE_MS = 10_000

/**
 * Shared SWR defaults.
 * One dedupe window keeps a cold boot from fetching the same URL per consumer.
 */
export const SWR_DEFAULTS = {
  dedupingInterval: SWR_DEDUPE_MS,
} as const
