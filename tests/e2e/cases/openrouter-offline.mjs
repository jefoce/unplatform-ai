import { openApp, setPrompt } from '../lib/dom.mjs'

const WAIT_MS = 30_000

const GENERATE = '[data-landmark="generate-action"] button'

/**
 * Text the generate button points at through aria-describedby.
 */
function describedText(driver) {
  return driver.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(GENERATE)})
    if (button === null) return null
    const ids = (button.getAttribute('aria-describedby') ?? '').split(/\\s+/).filter(Boolean)
    const text = ids
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim()
    return { isDisabled: button.disabled === true, text }
  })()`)
}

async function setOffline(server, isOffline) {
  await server.api('/api/dev/openrouter-mock/offline', {
    method: 'POST',
    body: JSON.stringify({ isOffline }),
  })
}

async function openRouterOfflineCase(context) {
  const { driver, server } = context

  try {
    await setOffline(server, true)
    await openApp(context)
    await setPrompt(driver, 'e2e openrouter offline generate')
    await driver.waitFor(
      `(() => {
        const button = document.querySelector(${JSON.stringify(GENERATE)})
        return button !== null && button.disabled === true
      })()`,
      WAIT_MS,
      'a disabled Generate button while OpenRouter is offline',
    )

    const offline = await describedText(driver)

    if (
      offline === null ||
      offline.text !== 'OpenRouter is not reachable. Check your connection.'
    ) {
      throw new Error(`Offline reason is ${JSON.stringify(offline)}`)
    }

    await setOffline(server, false)
    await openApp(context)
    await driver.waitFor(
      `(() => {
        const button = document.querySelector(${JSON.stringify(GENERATE)})
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'Generate to re-enable after OpenRouter comes back',
    )

    const online = await describedText(driver)

    console.log('[openrouter-offline]', JSON.stringify({ offline, online }))

    if (online !== null && online.text.includes('OpenRouter is not reachable')) {
      throw new Error(`The offline reason survived reconnect: ${JSON.stringify(online)}`)
    }
  } finally {
    await setOffline(server, false).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/generator/**', 'src/server/providers/openrouter/**']

export const openRouterOfflineCases = [
  {
    name: 'openrouter/offline-disables-generate',
    run: openRouterOfflineCase,
  },
]
