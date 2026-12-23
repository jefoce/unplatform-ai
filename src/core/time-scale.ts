import { IS_INLINED_E2E } from './fast-timing-gate.ts'

/**
 * Largest divisor an e2e build may request.
 */
const MAX_TIME_SCALE = 20

/**
 * Test-only divisor for e2e waits. One in every other build.
 * E2E_FAST=0 and a scale outside 1..MAX keep one.
 */
export function timeScale(): number {
  if (!IS_INLINED_E2E) {
    return 1
  }

  if (process.env.NEXT_PUBLIC_E2E_FAST === '0' || process.env.E2E_FAST === '0') {
    return 1
  }

  const scale = Number(process.env.NEXT_PUBLIC_E2E_TIME_SCALE)

  if (!Number.isFinite(scale) || scale <= 0) {
    return 1
  }

  return Math.min(scale, MAX_TIME_SCALE)
}

/**
 * A wait divided by the active time scale.
 */
export function scaled(ms: number): number {
  return ms / timeScale()
}
