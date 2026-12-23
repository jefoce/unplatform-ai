import { isNil } from 'lodash-es'

import { IS_INLINED_E2E } from '@/core/fast-timing-gate'

interface EndpointPollProbe {
  probes: number
  stamps: number[]
  delays: number[]
  scheduled: number[]
  nextAt: number | null
  lastScheduledProbes: number
}

interface E2eEndpointPollWindow extends Window {
  __e2eEndpointPoll?: EndpointPollProbe
}

function probe(): EndpointPollProbe | null {
  if (!IS_INLINED_E2E || typeof window === 'undefined') {
    return null
  }

  const holder = window as E2eEndpointPollWindow

  holder.__e2eEndpointPoll ??= {
    probes: 0,
    stamps: [],
    delays: [],
    scheduled: [],
    nextAt: null,
    lastScheduledProbes: -1,
  }

  return holder.__e2eEndpointPoll
}

/**
 * Records one health probe start for the schedule case.
 * Inert outside the inlined e2e build.
 */
export function recordEndpointProbe(): void {
  const stats = probe()

  if (isNil(stats)) {
    return
  }

  stats.probes += 1
  stats.stamps.push(Date.now())
  stats.nextAt = null
}

/**
 * Records one scheduled probe time, once per offline step.
 * Inert outside the inlined e2e build.
 */
export function recordEndpointSchedule(delayMs: number): void {
  const stats = probe()

  if (isNil(stats) || delayMs <= 0) {
    return
  }

  if (stats.probes === stats.lastScheduledProbes) {
    return
  }

  const now = Date.now()

  stats.nextAt = now + delayMs
  stats.delays.push(delayMs)
  stats.scheduled.push(now)
  stats.lastScheduledProbes = stats.probes
}
