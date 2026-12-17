import { openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const RECONNECTING = `window.__e2e.all('[role="status"]').some((node) => node.innerText.includes('Reconnecting'))`

async function waitForTruth(check, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    if (await check()) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 100)
    })
  }

  throw new Error(`Timed out waiting for ${message}`)
}

async function reconnectCase(context) {
  const { driver, server } = context
  let isRunning = true

  try {
    await openApp(context)
    await driver.waitFor(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the app shell',
    )
    await waitForTruth(
      () => driver.evaluate(RECONNECTING).then((value) => !value),
      5000,
      'no reconnect overlay',
    )

    await server.stop()
    isRunning = false
    await driver.waitFor(RECONNECTING, WAIT_MS, 'the reconnect overlay')

    await server.restart()
    isRunning = true
    await waitForTruth(
      () => driver.evaluate(RECONNECTING).then((value) => !value),
      WAIT_MS,
      'the reconnect overlay to clear',
    )

    const isMounted = await driver.evaluate(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    )

    if (!isMounted) {
      throw new Error('The app shell disappeared after the server restart')
    }
  } finally {
    if (!isRunning) {
      await server.restart().catch(() => null)
    }
  }
}

export const widths = [1440]

export const globs = ['src/features/studio/**', 'src/features/shared/**']

export const reconnectCases = [
  {
    name: 'server/reconnect',
    run: reconnectCase,
  },
]
