import { openApp } from '../lib/dom.mjs'
import { e2eTimeScale } from '../lib/time-scale.mjs'

const SCALE = e2eTimeScale()
const BASE_MS = 15_000
const MAX_STEP_MS = 300_000
const JITTER = 0.2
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
 * Asserts the scaled poll schedule and that a probe follows each scheduled time,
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
    `Boolean(window.__e2eEndpointPoll) && window.__e2eEndpointPoll.delays.length >= ${STEP_COUNT} && window.__e2eEndpointPoll.stamps.length >= ${STEP_COUNT + 1}`,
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

    const gap = probe.stamps[step + 1] - probe.stamps[step]

    // The timer may fire late under load, so only reject an early or missing probe.
    if (gap < delay * 0.5) {
      throw new Error(
        `No probe followed the ${String(delay)} ms schedule at step ${String(step)}: gap ${String(gap)} ms`,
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
