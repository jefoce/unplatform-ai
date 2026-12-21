import fs from 'node:fs/promises'
import path from 'node:path'

import { clickLabelPrefix, openApp, waitForToastsToClear } from '../lib/dom.mjs'

const WAIT_MS = 15_000
const POLL_MS = 100
const KEY = 'OPENROUTER_API_KEY'
const STORED_KEY = 'sk-or-v1-keychain-1234'
const FILE_WARNING =
  "Keys in a file aren't encrypted. Any app or script running under your user account can read them. Use this only if you don't want to give Unplatform AI keychain access."
const FILE_PATH = '~/.unplatform-ai/secrets.json'

export const widths = [1440, 2560]

export const globs = [
  'src/core/keychain-copy.ts',
  'src/features/settings/**',
  'src/features/studio/Studio.tsx',
  'src/lib/api/settings.ts',
  'src/server/secrets/**',
  'src/ui/ConfirmDialog.tsx',
  'src/ui/Modal.tsx',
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

async function openStudio(context) {
  await openApp(context)
}

async function waitForText(driver, text, label) {
  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(text)})`,
    WAIT_MS,
    label ?? `the text ${text}`,
  )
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

async function waitForDialogGone(driver, text) {
  await driver.waitFor(
    `![...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(text)})
    })`,
    WAIT_MS,
    `the dialog with ${text} to close`,
  )
}

async function readDialogText(driver, text) {
  return driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(text)})
    })
    return dialog === undefined ? '' : dialog.innerText
  })()`)
}

async function clickButton(driver, label, scopeText = '') {
  const clicked = await driver.evaluate(`(() => {
    const buttons = [...document.querySelectorAll('button')].filter((node) => {
      const rect = node.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0 || node.disabled) return false
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    const button = buttons.find((node) => {
      if (${JSON.stringify(scopeText)} === '') return true
      const dialog = node.closest('[role="dialog"]')
      return dialog !== null && dialog.innerText.includes(${JSON.stringify(scopeText)})
    })
    if (button === undefined) return false
    button.scrollIntoView({ block: 'center' })
    button.click()
    return true
  })()`)

  assert(clicked, `No enabled ${label} button ${scopeText === '' ? '' : `in ${scopeText}`}`.trim())
}

async function clickDialogButton(driver, dialogText, label) {
  await clickButton(driver, label, dialogText)
}

async function clickChoice(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[role="radio"]')].find((item) => {
      return item.getClientRects().length > 0 && item.innerText.includes(${JSON.stringify(label)})
    })
    if (node === undefined) return false
    node.scrollIntoView({ block: 'center' })
    node.click()
    return true
  })()`)

  assert(clicked, `No visible choice ${label}`)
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

async function waitForStatus(server, predicate, label) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const status = await server.api('/api/settings/secrets')

    if (predicate(status)) {
      return status
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for ${label}`)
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

async function waitSaveEnabled(driver) {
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

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function assertNoDialog(driver, text) {
  const isOpen =
    await driver.evaluate(`[...document.querySelectorAll('[role="dialog"]')].some((node) => {
    return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(text)})
  })`)

  assert(!isOpen, `Unexpected dialog with ${text}`)
}

function statusWithKey(status) {
  return status.keys[KEY].set === true
}

async function probePassCase(context) {
  const { driver, server } = context

  await openStudio(context)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the stored key to load',
  )
  assert(status.prompt === null, 'Probe pass showed a prompt')
  await assertNoDialog(driver, 'Why:')

  await openSettings(driver)
  await driver.waitFor(
    `(document.querySelector('input[name=${JSON.stringify(KEY)}]')?.getAttribute('placeholder') ?? '').includes('1234')`,
    WAIT_MS,
    'the stored key placeholder',
  )
  await scrollKeysSection(driver)
  await captureDpr2(context, driver, 'keychain-probe-pass')
}

async function explainAccessCase(context) {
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
  const text = await readDialogText(driver, 'Why:')
  assert(text.includes('Where:'), 'Explain modal lacks Where')
  assert(text.includes('What the OS dialog will look like:'), 'Explain modal lacks OS dialog hint')
  assert(text.includes('unplatform-ai › OPENROUTER_API_KEY'), 'Explain modal lacks the entry')
  assert(text.includes('Always Allow'), 'macOS explain modal lacks Always Allow')
  assert(text.includes("isn't notarized"), 'macOS explain modal lacks the notarized note')
  assert(!text.toLowerCase().includes('buy'), 'Explain modal mentions buying')
  await captureDpr2(context, driver, 'keychain-explain-access')

  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForDialogGone(driver, 'Why:')
  const status = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the keys to load after Continue',
  )
  assert(status.prompt === null, 'Continue left a prompt')
  await openSettings(driver)
  await driver.waitFor(
    `(document.querySelector('input[name=${JSON.stringify(KEY)}]')?.getAttribute('placeholder') ?? '').includes('1234')`,
    WAIT_MS,
    'the loaded key placeholder',
  )
  await captureDpr2(context, driver, 'keychain-explain-loaded')
}

async function noKeysCase(context) {
  const { driver, server } = context

  await openStudio(context)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.prompt === null
    },
    'the no-keys status',
  )
  assert(!statusWithKey(status), 'No-keys scenario loaded a key')
  await assertNoDialog(driver, 'Why:')
  await assertNoDialog(driver, 'Restore keys')
  await openSettings(driver)
  await scrollKeysSection(driver)
  await captureDpr2(context, driver, 'keychain-no-keys')
}

async function restoreCase(context) {
  const { driver, server } = context

  await openStudio(context)
  await waitForStatus(
    server,
    (next) => {
      return next.prompt?.kind === 'restore'
    },
    'the restore prompt',
  )
  await waitForDialogText(driver, 'Restore keys from your Keychain?')
  const text = await readDialogText(driver, 'Restore keys from your Keychain?')
  assert(
    text.includes('Unplatform AI found keys saved earlier in your Keychain'),
    'Restore modal lacks body',
  )
  assert(text.includes('unplatform-ai › OPENROUTER_API_KEY'), 'Restore modal lacks the entry')
  await captureDpr2(context, driver, 'keychain-restore-prompt')

  await clickDialogButton(driver, 'Restore keys from your Keychain?', 'Not now')
  await waitForDialogGone(driver, 'Restore keys from your Keychain?')
  await openSettings(driver)
  await scrollKeysSection(driver)
  await waitForText(driver, 'Restore keys', 'the Restore keys button')
  await clickButton(driver, 'Restore keys')
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next) && next.restoreAvailable === false
    },
    'the restored keys',
  )
  await driver.waitFor(
    `![...document.querySelectorAll('button')].some((node) => node.innerText.trim() === 'Restore keys')`,
    WAIT_MS,
    'the Restore keys button to disappear',
  )
  await captureDpr2(context, driver, 'keychain-restore-done')

  await openStudio(context)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the restored key after reload',
  )
  assert(status.prompt === null, 'Reload showed a restore prompt')
  await assertNoDialog(driver, 'Restore keys')
}

async function deniedRetryCase(context) {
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
  await clickDialogButton(driver, 'Why:', 'Continue')
  await waitForDialogGone(driver, 'Why:')
  await openSettings(driver)
  await waitForText(driver, 'Keychain access was denied', 'the denied notice')
  await waitForText(driver, 'Try again', 'the Try again button')
  await waitForText(driver, 'Use a file instead', 'the Use a file instead button')
  await captureDpr2(context, driver, 'keychain-denied')

  await clickButton(driver, 'Try again')
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next) && next.denied === false
    },
    'the recovered keys',
  )
  await driver.waitFor(
    `!document.body.innerText.includes('Keychain access was denied')`,
    WAIT_MS,
    'the denied notice to clear',
  )
  await driver.waitFor(
    `(document.querySelector('input[name=${JSON.stringify(KEY)}]')?.getAttribute('placeholder') ?? '').includes('1234')`,
    WAIT_MS,
    'the recovered key placeholder',
  )
  await captureDpr2(context, driver, 'keychain-denied-recovered')
}

async function fileWarningCase(context) {
  const { driver, server } = context

  await openStudio(context)
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.requiresFileConsent === true
    },
    'the file consent status',
  )
  await openSettings(driver)
  await scrollKeysSection(driver)
  const keysText = await driver.evaluate(
    `document.querySelector('[data-keys-section]')?.innerText ?? ''`,
  )
  assert(keysText.includes('Local file (less secure)'), 'Keys section lacks Local file')
  assert(
    !keysText.includes('System keychain (recommended)'),
    'Linux no-store showed System keychain',
  )
  assert(keysText.includes(FILE_WARNING), 'Keys section lacks the file warning')
  assert(keysText.includes(FILE_PATH), 'Keys section lacks the file path')

  await typeSecret(driver, KEY, STORED_KEY)
  await waitSaveEnabled(driver)
  await clickButton(driver, 'Save', 'Settings')
  await waitForDialogText(driver, 'Save keys to a file?')
  const confirmText = await readDialogText(driver, 'Save keys to a file?')
  assert(confirmText.includes('No system keyring'), 'File save confirm lacks no-keyring note')
  assert(confirmText.includes(FILE_PATH), 'File save confirm lacks the file path')
  assert(confirmText.includes(FILE_WARNING), 'File save confirm lacks the warning')
  await captureDpr2(context, driver, 'keychain-file-warning')

  await clickDialogButton(driver, 'Save keys to a file?', 'Cancel')
  await waitForDialogGone(driver, 'Save keys to a file?')
  const statusAfterCancel = await server.api('/api/settings/secrets')
  assert(!statusWithKey(statusAfterCancel), 'Cancel saved the key')
  const file = path.join(server.storageRoot, 'secrets.json')
  await assertNoFile(file)

  await clickButton(driver, 'Save', 'Settings')
  await waitForDialogText(driver, 'Save keys to a file?')
  await clickDialogButton(driver, 'Save keys to a file?', 'Save to file')
  await waitForDialogGone(driver, 'Save keys to a file?')
  await waitForStatus(
    server,
    (next) => {
      return statusWithKey(next) && next.storageChoice === 'file'
    },
    'the file save',
  )
  const stat = await fs.stat(file)
  const saved = JSON.parse(await fs.readFile(file, 'utf8'))
  assert(saved[KEY] === STORED_KEY, 'secrets.json lacks the saved key')
  if (process.platform !== 'win32') {
    assert((stat.mode & 0o777) === 0o600, `secrets.json mode is ${(stat.mode & 0o777).toString(8)}`)
  }
  await captureDpr2(context, driver, 'keychain-file-saved')
}

async function assertNoFile(file) {
  let exists = true

  try {
    await fs.access(file)
  } catch {
    exists = false
  }

  assert(!exists, `Unexpected file ${file}`)
}

async function switchWarningCase(context) {
  const { driver, server } = context

  await openStudio(context)
  await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the stored key',
  )
  await openSettings(driver)
  await scrollKeysSection(driver)
  await driver.waitFor(
    `[...document.querySelectorAll('[data-keys-section] [role="radio"]')].some((node) => {
      return node.innerText.includes('System keychain (recommended)') && node.getAttribute('aria-checked') === 'true'
    })`,
    WAIT_MS,
    'the System keychain choice',
  )

  await clickChoice(driver, 'Local file (less secure)')
  await waitForDialogText(driver, 'Store keys in a file?')
  const confirmText = await readDialogText(driver, 'Store keys in a file?')
  assert(confirmText.includes(FILE_WARNING), 'Switch confirm lacks the warning')
  await captureDpr2(context, driver, 'keychain-switch-warning')

  await clickDialogButton(driver, 'Store keys in a file?', 'Use a file')
  await waitForDialogGone(driver, 'Store keys in a file?')
  const status = await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'file' && next.storage === 'file' && statusWithKey(next)
    },
    'the file storage switch',
  )
  assert(status.keys[KEY].set === true, 'Key missing after switching to file')
  assert(Object.keys(server.keychainValues()).length === 0, 'Keychain mock still holds keys')
  await captureDpr2(context, driver, 'keychain-switched-file')

  await clickChoice(driver, 'System keychain (recommended)')
  await waitForDialogText(driver, 'Store keys in the system keychain?')
  await clickDialogButton(driver, 'Store keys in the system keychain?', 'Use the system keychain')
  await waitForDialogGone(driver, 'Store keys in the system keychain?')
  await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'system' && next.storage === 'system' && statusWithKey(next)
    },
    'the system storage switch',
  )
  assert(server.keychainValues()[KEY] === STORED_KEY, 'Keychain mock did not receive the key back')
}

async function thirdButtonCase(context) {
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
  await clickDialogButton(driver, 'Why:', 'Use a file instead')
  await waitForDialogText(driver, 'Store keys in a file?')
  const confirmText = await readDialogText(driver, 'Store keys in a file?')
  assert(confirmText.includes(FILE_WARNING), 'Third-button confirm lacks the warning')
  await captureDpr2(context, driver, 'keychain-third-button-warning')

  await clickDialogButton(driver, 'Store keys in a file?', 'Use a file')
  await waitForDialogGone(driver, 'Why:')
  const status = await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'file' && next.storage === 'file' && statusWithKey(next)
    },
    'the file choice from the explanation modal',
  )
  assert(status.prompt === null, 'Third button left a prompt')
  assert(Object.keys(server.keychainValues()).length === 0, 'Keychain mock still holds keys')
  await captureDpr2(context, driver, 'keychain-third-button-done')
}

export const keychainCases = [
  {
    name: 'keychain/probe-pass',
    run: probePassCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'has-access',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
  {
    name: 'keychain/explain-access',
    run: explainAccessCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
  {
    name: 'keychain/no-keys',
    run: noKeysCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'no-keys',
    },
  },
  {
    name: 'keychain/restore',
    run: restoreCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'restore',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
  {
    name: 'keychain/denied-retry',
    run: deniedRetryCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'denied',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
  {
    name: 'keychain/file-warning',
    run: fileWarningCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'no-secure-store',
      E2E_MOCK_OS: 'linux',
    },
  },
  {
    name: 'keychain/switch-warning',
    run: switchWarningCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'has-access',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
  {
    name: 'keychain/third-button',
    run: thirdButtonCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'needs-access',
      E2E_MOCK_OS: 'macos',
      E2E_MOCK_SECRETS: JSON.stringify({ [KEY]: STORED_KEY }),
    },
  },
]
