import { isEmpty } from 'lodash-es'

import { FALLBACK_P95_MS } from '@/core/constants'

/**
 * Nearest-rank p95 of frame durations in milliseconds.
 * Returns 0 for an empty series.
 */
export function p95(samples: readonly number[]): number {
  if (isEmpty(samples)) {
    return 0
  }

  const sorted = [...samples].sort((left, right) => {
    return left - right
  })

  const rank = Math.ceil(sorted.length * 0.95) - 1
  const index = Math.min(sorted.length - 1, Math.max(0, rank))

  return sorted[index] ?? 0
}

/**
 * True when a probe p95 is slow enough to drop Full to Light.
 */
export function shouldFallback(p95Ms: number): boolean {
  return p95Ms > FALLBACK_P95_MS
}

export interface GlassProbeGate {
  isFull: boolean
  isFallback: boolean
  hasActiveToolRun: boolean
}

/**
 * True only when a Full probe is safe to start.
 * A running tool or an applied fallback keeps the current decision.
 */
export function shouldProbeGlass(gate: GlassProbeGate): boolean {
  const { isFull, isFallback, hasActiveToolRun } = gate

  return isFull && !isFallback && !hasActiveToolRun
}
