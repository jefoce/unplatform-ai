/**
 * Shared SWR defaults.
 * One dedupe window keeps a cold boot from fetching the same URL per consumer.
 */
export const SWR_DEFAULTS = {
  dedupingInterval: 10_000,
} as const
