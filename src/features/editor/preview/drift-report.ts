import { uniq } from 'lodash-es'

import { type DriftStats, driftStats, settleSec } from '@/core/editor/sync'

import type { DriftSample } from './drift-recorder'

/** The first second holds the start delay, so it is reported on its own. */
const WARM_UP_SEC = 1

/** One frame at 24 fps. */
const LOCK_SEC = 0.042

export interface PlayerDrift {
  key: string
  settleSec: number | null
  start: DriftStats
  steady: DriftStats
}

function statsOf(samples: DriftSample[], isWanted: (sample: DriftSample) => boolean): DriftStats {
  return driftStats(
    samples.filter(isWanted).map((sample) => {
      return sample.driftSec
    }),
  )
}

export function playerDrift(samples: DriftSample[]): PlayerDrift[] {
  const keys = uniq(
    samples.map((sample) => {
      return sample.key
    }),
  )

  return keys.map((key) => {
    const own = samples.filter((sample) => {
      return sample.key === key
    })

    return {
      key,
      settleSec: settleSec(own, LOCK_SEC),
      start: statsOf(own, (sample) => {
        return sample.sinceStartSec < WARM_UP_SEC
      }),
      steady: statsOf(own, (sample) => {
        return sample.sinceStartSec >= WARM_UP_SEC
      }),
    }
  })
}
