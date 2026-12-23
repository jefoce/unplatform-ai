import fs from 'node:fs/promises'
import path from 'node:path'

import { clickLabelPrefix, openApp } from '../lib/dom.mjs'

const WAIT_MS = 15_000
const ACTION_LIMIT_MS = 2_000
const POLL_MS = 100
const KEY = 'OPENROUTER_API_KEY'
const STORED_KEY = 'sk-or-v1-keychain-1234'
const WAITING_TEXT = 'Waiting for macOS. Answer the system dialog.'
const ENDPOINT_FILE = path.join('data', 'endpoints.json')
const NO_MOCKS = {
  OPENROUTER_MOCK: null,
  CUSTOM_ENDPOINT_MOCK: null,
  REMOTE_MOCK: null,
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/keychain-copy.ts',
  'src/features/settings/**',
  'src/features/studio/Studio.tsx',
  'src/lib/api/settings.ts',
  'src/lib/api/secrets-refresh.ts',
  'src/server/secrets/**',
  'tests/e2e/cases/keychain-real.mjs',
  'tests/e2e/lib/server.mjs',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function baseEnv(extra = {}) {
  return {
    ...NO_MOCKS,
    E2E_MOCK_OS: 'macos',
    E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    ...extra,
  }
}

async function seedUnreachableEndpoint(server) {
  const file = path.join(server.storageRoot, ENDPOINT_FILE)

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(
    file,
    JSON.stringify({
      badgeCounter: 1,
      endpoints: [
        {
          id: 'e2e-unreachable',
          label: 'Unreachable endpoint',
          badge: 'E1',
          baseUrl: 'https://unreachable.invalid',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: null,
        },
      ],
    }),
  )
}

async function waitForStatus(server, predicate, label, timeoutMs = WAIT_MS) {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    const status = await server.api('/api/settings/secrets')

    if (predicate(status)) {
      return status
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for ${label}`)
}

async function waitForDialogText(driver, text) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(text)})
    })`,
    WAIT_MS,
    `the dialog with ${text}`,
  )
}

async function waitForDialogGone(driver, text, timeoutMs = WAIT_MS) {
  await driver.waitFor(
    `![...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(text)})
    })`,
    timeoutMs,
    `the dialog with ${text} to close`,
  )
}

async function clickDialogButton(driver, dialogText, label) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(dialogText)})
    })
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => {
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && !node.disabled && node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `No enabled ${label} button in ${dialogText}`)
}

async function openStudio(context) {
  await openApp(context)
}

async function openSettings(driver) {
  await clickLabelPrefix(driver, 'Settings')
  await waitForDialogText(driver, 'Settings')
}

async function scrollKeysSection(driver) {
  await driver.waitFor(
    `document.querySelector('[data-keys-section]') !== null`,
    WAIT_MS,
    'the keys section',
  )
  await driver.evaluate(`(() => {
    const section = document.querySelector('[data-keys-section]')
    if (section !== null) section.scrollIntoView({ block: 'center' })
  })()`)
}

async function waitForSaveEnabled(driver) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((dialog) => {
      if (!dialog.innerText.includes('Settings')) return false
      return [...dialog.querySelectorAll('button')].some((button) => {
        return button.innerText.trim() === 'Save' && !button.disabled
      })
    })`,
    WAIT_MS,
    'the enabled Save button',
  )
}

async function typeSecret(driver, name, value) {
  await driver.waitFor(
    `document.querySelector('input[name=${JSON.stringify(name)}]') !== null`,
    WAIT_MS,
    `the ${name} input`,
  )

  const changed = await driver.evaluate(`(() => {
    const input = document.querySelector('input[name=${JSON.stringify(name)}]')
    if (input === null || input.disabled) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)

  assert(changed, `Could not type into ${name}`)
}

async function typeSettingsField(driver, labelText, value) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((dialog) => {
      if (!dialog.innerText.includes('Settings')) return false
      return [...dialog.querySelectorAll('label')].some((label) => {
        return label.innerText.trim() === ${JSON.stringify(labelText)}
      })
    })`,
    WAIT_MS,
    `the ${labelText} field`,
  )

  const changed = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes('Settings')
    })
    if (dialog === undefined) return false
    const label = [...dialog.querySelectorAll('label')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(labelText)}
    })
    const input = label === undefined ? null : document.getElementById(label.htmlFor)
    if (!(input instanceof HTMLInputElement) || input.disabled) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)

  assert(changed, `Could not type into ${labelText}`)
}

async function waitForEndpointTokens(server) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const raw = server.keychainValues().CUSTOM_ENDPOINT_TOKENS
    const tokens = raw === undefined ? {} : JSON.parse(raw)
    const values = Object.values(tokens)

    if (values.includes('token-a') && values.includes('token-b')) {
      return tokens
    }

    await sleep(POLL_MS)
  }

  throw new Error('Endpoint tokens were not merged after the save')
}

async function shot(context, name) {
  const { driver } = context

  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitForPrompt(context) {
  const { driver, server } = context

  await openStudio(context)
  await waitForStatus(
    server,
    (next) => {
      return next.prompt?.kind === 'explain'
    },
    'the explain prompt',
  )
  await waitForDialogText(driver, 'Why:')
}

async function readsCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      window.__apiCalls = []
      const original = window.fetch
      window.fetch = function (input, init) {
        const url = typeof input === 'string' ? input : input.url
        const entry = { url, start: performance.now(), end: null }
        window.__apiCalls.push(entry)
        return original.call(this, input, init).finally(() => {
          entry.end = performance.now()
        })
      }
    })()`,
  })
  await waitForPrompt(context)
  const started = Date.now()

  await driver.waitFor(
    `document.body.innerText.includes('No generations yet')`,
    WAIT_MS,
    'the loaded empty history',
  )

  const historyMs = Date.now() - started

  assert(historyMs < 4000, `History took ${String(historyMs)}ms with the prompt open`)
  await sleep(2_200)
  const pendingCalls = await driver.evaluate(`window.__apiCalls.filter((entry) => {
    return entry.url.includes('/api/') && (entry.end === null || entry.end - entry.start > 2000)
  })`)

  assert(
    pendingCalls.length === 0,
    `API requests still pending or slow: ${JSON.stringify(pendingCalls)}`,
  )

  const readCheck = await driver.evaluate(`(async () => {
    const paths = [
      '/api/remote/status',
      '/api/models',
      '/api/credits',
      '/api/tools/available',
      '/api/tools/clean-up/engines',
      '/api/tools/available?role=segment&kind=image',
      '/api/endpoints',
    ]
    const startedAt = performance.now()
    const requests = paths.map(async (route) => {
      try {
        const response = await fetch(route, { signal: AbortSignal.timeout(2000) })
        await response.text()
        return { route, status: response.status }
      } catch (error) {
        return { route, error: String(error) }
      }
    })
    const plan = fetch('/api/references/plan', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ presetId: 'wan-3.0', ids: [] }),
      signal: AbortSignal.timeout(2000),
    }).then(async (response) => {
      await response.text()
      return { route: '/api/references/plan', status: response.status }
    }).catch((error) => {
      return { route: '/api/references/plan', error: String(error) }
    })
    requests.push(plan)
    const results = await Promise.all(requests)
    const entries = performance.getEntriesByType('resource')
      .filter((entry) => entry.name.includes('/api/'))
      .map((entry) => ({ name: entry.name, duration: entry.duration }))
    const slow = entries.filter((entry) => entry.duration > 2000)
    return {
      elapsed: performance.now() - startedAt,
      results,
      hasModels: entries.some((entry) => entry.name.includes('/api/models')),
      hasCredits: entries.some((entry) => entry.name.includes('/api/credits')),
      hasRemote: entries.some((entry) => entry.name.includes('/api/remote/status')),
      slow,
    }
  })()`)

  const failed = readCheck.results.filter((result) => {
    return result.error !== undefined
  })

  assert(failed.length === 0, `Read routes did not answer: ${JSON.stringify(failed)}`)
  assert(readCheck.slow.length === 0, `Slow API requests: ${JSON.stringify(readCheck.slow)}`)
  assert(readCheck.elapsed < 2500, `Read routes took ${String(readCheck.elapsed)}ms`)
  await waitForDialogText(driver, 'Why:')
  await shot(context, 'keychain-real-reads')
}

async function continueCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await waitForPrompt(context)
  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForDialogText(driver, WAITING_TEXT)
  await driver.waitFor(
    `(() => {
      const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
        return node.getClientRects().length > 0 && node.innerText.includes('Why:')
      })
      if (dialog === undefined) return false
      const buttons = [...dialog.querySelectorAll('button')]
      const continueButton = buttons.find((node) => node.innerText.trim() === 'Continue')
      const notNow = buttons.find((node) => node.innerText.trim() === 'Not now')
      return continueButton?.getAttribute('aria-busy') === 'true' && notNow?.disabled === false
    })()`,
    WAIT_MS,
    'the waiting state with an enabled Not now',
  )
  await shot(context, 'keychain-real-continue-waiting')
  await driver.waitFor(
    `document.querySelector('[role="dialog"]') === null || ![...document.querySelectorAll('[role="dialog"]')].some((node) => node.getClientRects().length > 0 && node.innerText.includes('Why:'))`,
    WAIT_MS,
    'the explain dialog to close',
  )
  const replyAt = server.keychainReplyAt()

  assert(replyAt > 0, 'No bridge reply was recorded')
  const finishedAt = Date.now()

  assert(
    finishedAt - replyAt <= ACTION_LIMIT_MS,
    `Continue finished ${String(finishedAt - replyAt)}ms after the bridge reply`,
  )
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.keys[KEY].set === true
    },
    'the keys after Continue',
  )
  await shot(context, 'keychain-real-continue-done')
}

async function notNowAllowCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await waitForPrompt(context)
  const clickedAt = Date.now()

  await clickDialogButton(driver, 'Why:', 'Not now')
  await waitForDialogGone(driver, 'Why:', 2000)
  const closedMs = Date.now() - clickedAt

  assert(closedMs <= ACTION_LIMIT_MS, `Not now closed after ${String(closedMs)}ms`)
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.prompt === null && next.probeState === 'needs-access'
    },
    'the dismissed prompt',
  )
  await openSettings(driver)
  await scrollKeysSection(driver)
  await driver.waitFor(
    `[...document.querySelectorAll('button')].some((node) => {
      return node.getClientRects().length > 0 && node.innerText.trim() === 'Allow keychain access' && !node.disabled
    })`,
    WAIT_MS,
    'the Allow keychain access button',
  )
  await shot(context, 'keychain-real-not-now-settings')

  const allowClicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.trim() === 'Allow keychain access'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(allowClicked, 'Could not click Allow keychain access')
  await waitForDialogText(driver, 'Why:')
  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForDialogGone(driver, 'Why:')
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.keys[KEY].set === true
    },
    'the keys after Allow and Continue',
  )
  await shot(context, 'keychain-real-not-now-allowed')
}

async function useFileCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await waitForPrompt(context)
  await clickDialogButton(driver, 'Why:', 'Use a file instead')
  await waitForDialogText(driver, 'Store keys in a file?')
  const warning = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes('Store keys in a file?')
    })
    return dialog === undefined ? '' : dialog.innerText
  })()`)

  assert(
    warning.includes('macOS will still ask because moving keys reads the keychain.'),
    'File dialog lacks the keychain move warning',
  )
  await clickDialogButton(driver, 'Store keys in a file?', 'Use a file')
  await waitForDialogGone(driver, 'Store keys in a file?')
  await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'file' && next.storage === 'file'
    },
    'the file storage switch',
  )
  const replyAt = server.keychainReplyAt()

  assert(replyAt > 0, 'No bridge reply was recorded for Use a file')
  const finishedAt = Date.now()

  assert(
    finishedAt - replyAt <= ACTION_LIMIT_MS,
    `Use a file finished ${String(finishedAt - replyAt)}ms after the bridge reply`,
  )
  const saved = JSON.parse(await fs.readFile(path.join(server.storageRoot, 'secrets.json'), 'utf8'))

  assert(saved[KEY] === STORED_KEY, 'secrets.json lacks the moved key')
  await shot(context, 'keychain-real-use-file')
}

async function denyCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await waitForPrompt(context)
  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForDialogText(driver, 'Keychain access was denied')
  await driver.waitFor(
    `(() => {
      const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
        return node.getClientRects().length > 0 && node.innerText.includes('Keychain access was denied')
      })
      if (dialog === undefined) return false
      const labels = [...dialog.querySelectorAll('button')].map((node) => node.innerText.trim())
      return labels.includes('Try again') && labels.includes('Use a file instead')
    })()`,
    WAIT_MS,
    'the denied modal with Try again and Use a file instead',
  )
  const status = await waitForStatus(
    server,
    (next) => {
      return next.denied === true && next.prompt === null
    },
    'the denied status',
  )

  assert(status.denied === true, 'Deny did not set denied status')
  await shot(context, 'keychain-real-denied')
}

async function denySwitchCase(context) {
  const { driver, server } = context

  await seedUnreachableEndpoint(server)
  await waitForPrompt(context)
  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForStatus(
    server,
    (next) => {
      return next.loaded === true && next.keys[KEY].set === true
    },
    'the loaded key',
  )
  await openSettings(driver)
  await scrollKeysSection(driver)
  const picked = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-keys-section] [role="radio"]')].find((item) => {
      return item.getClientRects().length > 0 && item.innerText.includes('Local file (less secure)')
    })
    if (node === undefined) return false
    node.scrollIntoView({ block: 'center' })
    node.click()
    return true
  })()`)

  assert(picked, 'Could not pick file storage')
  await waitForDialogText(driver, 'Store keys in a file?')
  await clickDialogButton(driver, 'Store keys in a file?', 'Use a file')
  await waitForDialogText(driver, 'Start with an empty file?')
  await clickDialogButton(driver, 'Start with an empty file?', 'Start with an empty file')
  await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'file' && next.storage === 'file'
    },
    'the empty file storage switch',
  )
  assert(server.keychainValues()[KEY] === STORED_KEY, 'The keychain item was changed')
  const fileRaw = JSON.parse(
    await fs.readFile(path.join(server.storageRoot, 'secrets.json'), 'utf8'),
  )

  assert(Object.keys(fileRaw).length === 0, 'The empty file has saved keys')
  await shot(context, 'keychain-real-deny-switch')
}

async function notNowEndpointSaveCase(context) {
  const { driver, server } = context

  await waitForPrompt(context)
  await clickDialogButton(driver, 'Why:', 'Not now')
  await waitForDialogGone(driver, 'Why:', 2000)
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.prompt === null && next.probeState === 'needs-access'
    },
    'the dismissed prompt',
  )
  await openSettings(driver)
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((dialog) => {
      if (!dialog.innerText.includes('Settings')) return false
      return [...dialog.querySelectorAll('button')].some((button) => {
        return button.innerText.trim() === '+ Add endpoint' && !button.disabled
      })
    })`,
    WAIT_MS,
    'the enabled Add endpoint button',
  )
  await clickDialogButton(driver, 'Settings', '+ Add endpoint')
  await typeSettingsField(driver, 'Label', 'Studio')
  await typeSettingsField(driver, 'URL', 'http://127.0.0.1:8188')
  await typeSettingsField(driver, 'Token (optional)', 'token-b')
  await waitForSaveEnabled(driver)
  await clickDialogButton(driver, 'Settings', 'Save')

  const tokens = await waitForEndpointTokens(server)

  assert(
    Object.keys(tokens).length === 2,
    `Endpoint tokens were merged to ${JSON.stringify(tokens)}`,
  )
  assert(
    server.keychainValues()[KEY] === STORED_KEY,
    'Saving an endpoint changed the other stored key',
  )
  await waitForStatus(
    server,
    (next) => {
      return (
        next.loading === false &&
        next.loaded === true &&
        next.keys[KEY].set === true &&
        next.keys.CUSTOM_ENDPOINT_TOKENS.set === true
      )
    },
    'the keys after saving an endpoint',
  )
  await shot(context, 'keychain-real-not-now-endpoint')
}

async function saveDeniedCase(context) {
  const { driver, server } = context

  await openStudio(context)
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.loaded === true && next.keys[KEY].set === true
    },
    'the loaded key',
  )
  await openSettings(driver)
  await scrollKeysSection(driver)
  await typeSecret(driver, KEY, 'sk-or-v1-new-5678')
  await waitForSaveEnabled(driver)
  await clickDialogButton(driver, 'Settings', 'Save')
  await driver.waitFor(
    `document.body.innerText.includes('Could not save to the keychain')`,
    WAIT_MS,
    'the save error toast',
  )
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((dialog) => {
      if (!dialog.innerText.includes('Settings')) return false
      const save = [...dialog.querySelectorAll('button')].find((button) => {
        return button.innerText.trim() === 'Save'
      })
      return save !== undefined && save.getAttribute('aria-busy') !== 'true'
    })`,
    WAIT_MS,
    'the Save button to stop loading',
  )

  const status = await waitForStatus(
    server,
    (next) => {
      return (
        next.loading === false &&
        next.loaded === true &&
        next.keys[KEY].set === true &&
        next.keys[KEY].hint === '1234'
      )
    },
    'the old key after the failed save',
  )

  assert(status.denied === false, 'The failed save hid the key form')
  assert(server.keychainValues()[KEY] === STORED_KEY, 'The failed save changed the stored key')
  await shot(context, 'keychain-real-save-denied')
}

export const keychainRealCases = [
  {
    name: 'keychain-real/reads',
    run: readsCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_KEYCHAIN_DELAY_MS: '6000',
    }),
  },
  {
    name: 'keychain-real/continue',
    run: continueCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_KEYCHAIN_DELAY_MS: '3000',
    }),
  },
  {
    name: 'keychain-real/not-now-allow',
    run: notNowAllowCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'needs-access',
    }),
  },
  {
    name: 'keychain-real/use-file',
    run: useFileCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_KEYCHAIN_DELAY_MS: '3000',
    }),
  },
  {
    name: 'keychain-real/deny-switch',
    run: denySwitchCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'deny-switch',
    }),
  },
  {
    name: 'keychain-real/deny',
    run: denyCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'denied',
    }),
  },
  {
    name: 'keychain-real/not-now-endpoint',
    run: notNowEndpointSaveCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_SECRETS: JSON.stringify({
        [KEY]: STORED_KEY,
        CUSTOM_ENDPOINT_TOKENS: JSON.stringify({ 'existing-a': 'token-a' }),
      }),
    }),
  },
  {
    name: 'keychain-real/save-denied',
    run: saveDeniedCase,
    needsSeed: false,
    fresh: true,
    allowsOutbound: true,
    serverEnv: baseEnv({
      E2E_MOCK_KEYCHAIN: 'deny-save',
    }),
  },
]
