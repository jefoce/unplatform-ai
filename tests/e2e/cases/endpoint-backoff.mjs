import { openApp } from '../lib/dom.mjs'
import { e2eTimeScale } from '../lib/time-scale.mjs'

const SCALE = e2eTimeScale()
const BASE_MS = 15_000
const MAX_STEP_MS = 300_000
const JITTER = 0.2
const LATE_MS = 1_000
const STEP_COUNT = 2
const WAIT_MS = Math.round(60_000 / SCALE) + 15_000

/**
 * Backoff delay for one offline step after the active test time scale.
 */
function expectedDelay(step) {
  return Math.min(BASE_MS * 2 ** step, MAX_STEP_MS) / SCALE
}

function withinJitter(actual, expected) {
  const low = Math.round(expected * (1 - JITTER)) - 1
  const high = Math.round(Math.min(expected * (1 + JITTER), MAX_STEP_MS / SCALE)) + 1

  return actual >= low && actual <= high
}

/**
 * Asserts the scaled poll schedule and that a probe lands in each scheduled slot,
 * rather than counting probes in a wall-clock window.
 */
async function run(context) {
  const { driver } = context

  await openApp(context)
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="generate-action"]')`,
    WAIT_MS,
    'the generate action',
  )

  await driver.waitFor(
    `Boolean(window.__e2eEndpointPoll) && window.__e2eEndpointPoll.delays.length >= ${STEP_COUNT} && window.__e2eEndpointPoll.scheduled.length >= ${STEP_COUNT} && window.__e2eEndpointPoll.stamps.length >= ${STEP_COUNT + 1}`,
    WAIT_MS,
    'the endpoint poll schedule',
  )

  const probe = await driver.evaluate('window.__e2eEndpointPoll')

  console.log('[endpoint-backoff]', JSON.stringify(probe))

  for (let step = 0; step < STEP_COUNT; step += 1) {
    const delay = probe.delays[step]
    const expected = expectedDelay(step)

    if (!withinJitter(delay, expected)) {
      throw new Error(
        `Step ${String(step)} scheduled ${String(delay)} ms, expected ${String(Math.round(expected))} ms within ${String(JITTER * 100)}%`,
      )
    }

    const scheduled = probe.scheduled[step]
    const matched = probe.stamps.some((stamp) => {
      return stamp >= scheduled && stamp <= scheduled + delay + LATE_MS
    })

    // Focus and reset can insert an extra probe, so scan every stamp for the slot.
    if (!matched) {
      throw new Error(
        `No probe fell in the ${String(delay)} ms window from ${String(scheduled)} at step ${String(step)}`,
      )
    }
  }
}

export const widths = [1440]

export const globs = ['src/lib/api/endpoints-status.ts', 'src/lib/api/endpoint-poll.ts']

export const endpointBackoffCases = [
  {
    name: 'endpoints/poll-backoff',
    run,
  },
]
