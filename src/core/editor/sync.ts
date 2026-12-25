import { isEmpty } from 'lodash-es'

/** Drift that starts a correction. Under one frame at 30 fps. */
const SYNC_START_SEC = 0.03

/** Drift that ends a correction. The gap to the start value stops flapping. */
const SYNC_STOP_SEC = 0.008

/** Above this the player leaves and joins again, see `PlaybackEngine`. */
const SYNC_REJOIN_SEC = 0.08

/** One fixed step. WebKit stutters when the rate changes often. */
const SYNC_RATE_STEP = 0.05

export interface SyncAction {
  shouldRejoin: boolean
  rate: number
}

/** `driftSec` is player time minus clock time, so a positive value means early. */
interface SyncActionParams {
  driftSec: number

  /** Rate the player runs at now. */
  rate: number

  /** False while an earlier start or join still settles. */
  canRejoin: boolean
}

/** Picks how one player gets back to the clock. */
export function syncAction(params: SyncActionParams): SyncAction {
  const { driftSec, rate, canRejoin } = params
  const size = Math.abs(driftSec)

  if (size > SYNC_REJOIN_SEC && canRejoin) {
    return { shouldRejoin: true, rate: 1 }
  }

  const isCorrecting = rate !== 1
  const limit = isCorrecting ? SYNC_STOP_SEC : SYNC_START_SEC

  if (size <= limit) {
    return { shouldRejoin: false, rate: 1 }
  }

  return { shouldRejoin: false, rate: 1 - Math.sign(driftSec) * SYNC_RATE_STEP }
}

export interface DriftStats {
  count: number
  meanMs: number
  p95Ms: number
  maxMs: number
}

/** Mean keeps its sign. p95 and max use the size of the drift. */
export function driftStats(samplesSec: readonly number[]): DriftStats {
  if (isEmpty(samplesSec)) {
    return { count: 0, meanMs: 0, p95Ms: 0, maxMs: 0 }
  }

  const sizes = samplesSec
    .map((value) => {
      return Math.abs(value)
    })
    .sort((a, b) => {
      return a - b
    })

  const total = samplesSec.reduce((sum, value) => {
    return sum + value
  }, 0)

  const p95 = sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.95))] ?? 0

  return {
    count: sizes.length,
    meanMs: (total / sizes.length) * 1000,
    p95Ms: p95 * 1000,
    maxMs: (sizes.at(-1) ?? 0) * 1000,
  }
}

export interface TimedDrift {
  sinceStartSec: number
  driftSec: number
}

/**
 * Seconds a player needs until its drift stays within the limit to the end.
 * Null when it never settles.
 */
export function settleSec(samples: readonly TimedDrift[], limitSec: number): number | null {
  const lastBad = samples.findLastIndex((sample) => {
    return Math.abs(sample.driftSec) > limitSec
  })

  if (lastBad === -1) {
    return 0
  }

  return samples[lastBad + 1]?.sinceStartSec ?? null
}
