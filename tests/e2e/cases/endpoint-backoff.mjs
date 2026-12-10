import { openApp } from '../lib/dom.mjs'
import { e2eTimeScale } from '../lib/time-scale.mjs'

const SCALE = e2eTimeScale()
const WAIT_MS = 30_000
const WINDOW_MS = Math.round(60_000 / SCALE)
const MAX_POLLS = 3

/**
 * Counts `/api/endpoints` reads over one scaled window while a mock endpoint
 * stays offline.
 */
async function run(context) {
  const { driver } = context
  const stamps = []

  const off = driver.on('Network.requestWillBeSent', (params) => {
    const url = params.request?.url ?? ''

    if (url.includes('/api/endpoints') && !url.includes('/api/endpoints/test')) {
      stamps.push(Date.now())
    }
  })

  await openApp(context)
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="generate-action"]')`,
    WAIT_MS,
    'the generate action',
  )

  const baseline = stamps.length

  try {
    await new Promise((resolve) => setTimeout(resolve, WINDOW_MS))
  } finally {
    off()
  }

  const polls = stamps.slice(baseline)
  const gaps = polls.slice(1).map((stamp, index) => {
    return stamp - polls[index]
  })

  console.log('[endpoint-backoff]', JSON.stringify({ polls: polls.length, gaps }))

  if (polls.length > MAX_POLLS) {
    throw new Error(
      `Endpoint health polled ${String(polls.length)} times in ${String(WINDOW_MS)} ms while offline: ${JSON.stringify(polls)}`,
    )
  }

  if (polls.length < 2) {
    throw new Error('The endpoint health poll stopped while offline')
  }

  const firstGap = polls[1] - polls[0]
  const secondGap = polls[2] - polls[1]

  if (polls.length > 2 && secondGap <= firstGap) {
    throw new Error(`The poll gap did not grow: ${String(firstGap)} then ${String(secondGap)}`)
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
