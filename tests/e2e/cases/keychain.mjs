import fs from 'node:fs/promises'
import path from 'node:path'

import { clickLabelPrefix, openApp, waitForToastsToClear } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 15_000
const POLL_MS = 100
const KEY = 'OPENROUTER_API_KEY'
const STORED_KEY = 'sk-or-v1-keychain-1234'
const FILE_WARNING =
  "Keys in a file aren't encrypted. Any app or script running under your user account can read them. Use this only if you don't want to give Unplatform AI keychain access."
const FILE_PATH = '~/.unplatform-ai/secrets.json'
const FILE_DIALOG_TITLE = 'Store keys in a file?'
const FILE_COMPARE_SYSTEM_TITLE = 'System keychain'
const FILE_COMPARE_SYSTEM_BODY = "Encrypted by your OS. Other apps can't read it."
const FILE_COMPARE_FILE_TITLE = 'File'
const FILE_COMPARE_FILE_BODY = 'Not encrypted. Any app running as you can read it.'
const FILE_CONFIRM_LINE = "Choose this only if you don't want to allow keychain access."
const KEEP_KEYCHAIN_LABEL = 'Keep keychain'
const USE_FILE_LABEL = 'Use a file'
const COPY_PATH_LABEL = 'Copy file path'
const SYSTEM_DIALOG_TITLE = 'Store keys in the system keychain?'
const USE_SYSTEM_LABEL = 'Use the system keychain'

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
  await driver.evaluate(`(() => {
    if (document.querySelector('input[name=${JSON.stringify(name)}]') !== null) return
    window.__e2e.all('button').find((node) => node.innerText.trim() === 'Enter keys by hand')?.click()
  })()`)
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

async function waitForChoice(driver, label) {
  await driver.waitFor(
    `[...document.querySelectorAll('[data-keys-section] [role="radio"]')].some((node) => {
      return node.innerText.includes(${JSON.stringify(label)}) && node.getAttribute('aria-checked') === 'true'
    })`,
    WAIT_MS,
    `${label} checked`,
  )
}

async function waitForNoMoving(driver) {
  await driver.waitFor(
    `!document.body.innerText.includes('Moving keys')`,
    WAIT_MS,
    'the moving keys state to end',
  )
}

async function waitForDialogFocus(driver, dialogText, label) {
  await driver.waitFor(
    `(() => {
      const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
        return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(dialogText)})
      })
      if (dialog === undefined) return false
      const active = document.activeElement
      return active !== null &&
        active.closest('[role="dialog"]') === dialog &&
        active.innerText.trim() === ${JSON.stringify(label)}
    })()`,
    WAIT_MS,
    `focus on ${label}`,
  )
}

async function readSecretsFile(server) {
  const file = path.join(server.storageRoot, 'secrets.json')

  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return null
    }

    throw error
  }
}

async function assertFileWarningDialog(driver, options = {}) {
  const confirmText = await readDialogText(driver, FILE_DIALOG_TITLE)

  assert(confirmText.includes(FILE_COMPARE_SYSTEM_TITLE), 'File warning lacks System keychain')
  assert(confirmText.includes(FILE_COMPARE_SYSTEM_BODY), 'File warning lacks the keychain detail')
  assert(confirmText.includes(FILE_COMPARE_FILE_TITLE), 'File warning lacks File')
  assert(confirmText.includes(FILE_COMPARE_FILE_BODY), 'File warning lacks the file detail')
  assert(confirmText.includes(FILE_CONFIRM_LINE), 'File warning lacks the choice line')
  assert(confirmText.includes(FILE_PATH), 'File warning lacks the file path')
  assert(confirmText.includes(KEEP_KEYCHAIN_LABEL), 'File warning lacks Keep keychain')
  assert(confirmText.includes(USE_FILE_LABEL), 'File warning lacks Use a file')

  const details = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getClientRects().length > 0 && node.innerText.includes(${JSON.stringify(FILE_DIALOG_TITLE)})
    })
    if (dialog === undefined) return null
    const useFile = [...dialog.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(USE_FILE_LABEL)}
    })
    const copy = dialog.querySelector('button[aria-label=${JSON.stringify(COPY_PATH_LABEL)}]')
    const pathNode = [...dialog.querySelectorAll('span')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(FILE_PATH)}
    })
    const systemChoice = [...document.querySelectorAll('[data-keys-section] [role="radio"]')].find((node) => {
      return node.innerText.includes('System keychain (recommended)')
    })
    return {
      hasUseFile: useFile !== undefined,
      isDanger: useFile !== undefined && useFile.className.includes('text-danger'),
      hasCopy: copy !== null,
      isMonospace: pathNode !== undefined && getComputedStyle(pathNode).fontFamily.toLowerCase().includes('mono'),
      isMoving: document.body.innerText.includes('Moving keys'),
      isSystemChecked: systemChoice !== undefined && systemChoice.getAttribute('aria-checked') === 'true',
    }
  })()`)

  assert(details !== null, 'File warning dialog not found')
  assert(details.hasUseFile, 'File warning lacks the danger button')
  assert(details.isDanger, 'Use a file lacks the danger style')
  assert(details.hasCopy, 'File warning lacks the copy path button')
  assert(details.isMonospace, 'File path is not monospace')
  assert(!details.isMoving, 'Moving keys showed before the confirm')

  if (options.expectSystemChecked !== false) {
    assert(details.isSystemChecked, 'Storage choice changed before the move')
  }

  await waitForDialogFocus(driver, FILE_DIALOG_TITLE, KEEP_KEYCHAIN_LABEL)
}

async function clickFileConfirm(driver) {
  await waitForDialogText(driver, FILE_DIALOG_TITLE)
  await clickDialogButton(driver, FILE_DIALOG_TITLE, USE_FILE_LABEL)
  await waitForDialogGone(driver, FILE_DIALOG_TITLE)
}

async function switchToFile(driver, server, options = {}) {
  await clickChoice(driver, 'Local file (less secure)')
  await waitForDialogText(driver, FILE_DIALOG_TITLE)

  if (options.assertWarning === true) {
    await assertFileWarningDialog(driver)

    if (options.screenshot !== undefined) {
      await captureDpr2(options.context, driver, options.screenshot)
    }
  }

  await clickFileConfirm(driver)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'file' && next.storage === 'file'
    },
    'the file storage switch',
  )

  await waitForChoice(driver, 'Local file (less secure)')
  await waitForNoMoving(driver)

  return status
}

async function switchToSystem(driver, server) {
  await clickChoice(driver, 'System keychain (recommended)')
  await waitForDialogText(driver, SYSTEM_DIALOG_TITLE)
  await clickDialogButton(driver, SYSTEM_DIALOG_TITLE, USE_SYSTEM_LABEL)
  await waitForDialogGone(driver, SYSTEM_DIALOG_TITLE)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.storageChoice === 'system' && next.storage === 'system'
    },
    'the system storage switch',
  )

  await waitForChoice(driver, 'System keychain (recommended)')
  await waitForNoMoving(driver)

  return status
}

function glassGroupExpression() {
  return `[...document.querySelectorAll('[role="tablist"]')].find((node) => {
    const labels = [...node.querySelectorAll('[role="tab"]')].map((tab) => tab.innerText.trim())
    return labels.includes('Light') && labels.includes('Off') &&
      labels.every((label) => label === 'Full' || label === 'Light' || label === 'Off')
  })`
}

async function clickOtherGlass(driver) {
  const clicked = await driver.evaluate(`(() => {
    const group = ${glassGroupExpression()}
    if (group === undefined) return false
    const tab = [...group.querySelectorAll('[role="tab"]')].find((node) => {
      return node.getAttribute('aria-selected') !== 'true'
    })
    if (tab === undefined) return false
    tab.click()
    return true
  })()`)

  assert(clicked, 'Could not change the glass level')
}

async function readStoredGlass(driver) {
  return driver.evaluate(`(() => {
    const raw = localStorage.getItem(${JSON.stringify(STORAGE_KEYS.glassLevel)})
    if (raw === null) return null
    return JSON.parse(raw).state?.level ?? null
  })()`)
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

async function assertNoDialogOrToastFor(driver, durationMs, label) {
  const deadline = Date.now() + durationMs

  while (Date.now() < deadline) {
    const state = await driver.evaluate(`(() => {
      const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter((node) => {
        return node.getClientRects().length > 0
      }).map((node) => node.innerText)
      const toasts = [...document.querySelectorAll('[data-sonner-toast]')].filter((node) => {
        return node.getClientRects().length > 0
      }).map((node) => node.innerText)
      return { dialogs, toasts }
    })()`)

    assert(state.dialogs.length === 0, `${label} showed a dialog: ${state.dialogs[0] ?? ''}`)
    assert(state.toasts.length === 0, `${label} showed a toast: ${state.toasts[0] ?? ''}`)
    await sleep(250)
  }
}

async function hasAccessRestartCase(context) {
  const { driver, server } = context

  await openStudio(context)
  const status = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the stored key on first start',
  )

  assert(status.prompt === null, 'Has-access start showed a prompt')
  await assertNoDialogOrToastFor(driver, 5000, 'Has-access start')
  await assertNoDialog(driver, 'Why:')
  await assertNoDialog(driver, 'Restore keys')

  await server.restart()
  const restarted = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && statusWithKey(next)
    },
    'the stored key after restart',
  )

  assert(restarted.prompt === null, 'Has-access restart showed a prompt')
  await assertNoDialogOrToastFor(driver, 5000, 'Has-access restart')
  await assertNoDialog(driver, 'Why:')
  await assertNoDialog(driver, 'Restore keys')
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
  await waitForChoice(driver, 'System keychain (recommended)')

  for (let cycle = 0; cycle < 3; cycle += 1) {
    const fileStatus = await switchToFile(driver, server, {
      assertWarning: cycle === 0,
      screenshot: cycle === 0 ? 'keychain-switch-warning' : undefined,
      context,
    })

    assert(statusWithKey(fileStatus), 'Key missing after switching to file')
    assert(Object.keys(server.keychainValues()).length === 0, 'Keychain mock still holds keys')
    const saved = await readSecretsFile(server)

    assert(saved !== null && saved[KEY] === STORED_KEY, 'secrets.json lacks the moved key')
    const footerText = await driver.evaluate(
      `[...document.querySelectorAll('[role="dialog"]')].find((node) => node.innerText.includes('Settings'))?.innerText ?? ''`,
    )
    assert(footerText.includes('Stored in a file'), 'Settings footer lacks the file store')
    assert(!footerText.includes('no system keychain found'), 'Settings footer claims no keychain')

    if (cycle === 0) {
      await captureDpr2(context, driver, 'keychain-switched-file')
    }

    const systemStatus = await switchToSystem(driver, server)

    assert(statusWithKey(systemStatus), 'Key missing after switching to system')
    assert(
      server.keychainValues()[KEY] === STORED_KEY,
      'Keychain mock did not receive the key back',
    )
    const cleared = await readSecretsFile(server)

    assert(cleared === null || cleared[KEY] === undefined, 'secrets.json still holds the moved key')
  }
}

async function switchCycleEmptyCase(context) {
  const { driver, server } = context

  await openStudio(context)
  const initial = await waitForStatus(
    server,
    (next) => {
      return next.loading === false && next.prompt === null
    },
    'the empty storage status',
  )

  assert(!statusWithKey(initial), 'Empty scenario loaded a key')
  await openSettings(driver)
  await scrollKeysSection(driver)
  await waitForChoice(driver, 'System keychain (recommended)')

  for (let cycle = 0; cycle < 3; cycle += 1) {
    const fileStatus = await switchToFile(driver, server)

    assert(!statusWithKey(fileStatus), 'Empty switch to file loaded a key')
    assert(Object.keys(server.keychainValues()).length === 0, 'Keychain mock gained a key')
    const saved = await readSecretsFile(server)

    assert(saved === null || saved[KEY] === undefined, 'secrets.json gained a key')

    const systemStatus = await switchToSystem(driver, server)

    assert(!statusWithKey(systemStatus), 'Empty switch to system loaded a key')
    assert(Object.keys(server.keychainValues()).length === 0, 'Keychain mock gained a key')
  }
}

async function nonKeySaveCase(context) {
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
  await driver.waitFor(
    `${glassGroupExpression()} !== undefined`,
    WAIT_MS,
    'the glass level control',
  )
  const beforeGlass = await readStoredGlass(driver)

  await clickOtherGlass(driver)
  await waitSaveEnabled(driver)
  await clickButton(driver, 'Save', 'Settings')
  await waitForText(driver, 'Settings saved', 'the saved toast')
  await assertNoDialog(driver, 'Save keys to a file?')
  await assertNoDialog(driver, FILE_DIALOG_TITLE)
  await waitForToastsToClear(driver)

  const afterGlass = await readStoredGlass(driver)

  assert(afterGlass !== null && afterGlass !== beforeGlass, 'Non-key glass save did not persist')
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
  await waitForDialogText(driver, FILE_DIALOG_TITLE)
  await assertFileWarningDialog(driver, { expectSystemChecked: false })
  await captureDpr2(context, driver, 'keychain-third-button-warning')

  await clickFileConfirm(driver)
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
    name: 'keychain/has-access-restart',
    run: hasAccessRestartCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'has-access',
      E2E_MOCK_OS: 'macos',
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
  {
    name: 'keychain/switch-cycle-empty',
    run: switchCycleEmptyCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'no-keys',
      E2E_MOCK_OS: 'macos',
    },
  },
  {
    name: 'keychain/non-key-save',
    run: nonKeySaveCase,
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_KEYCHAIN: 'no-secure-store',
      E2E_MOCK_OS: 'linux',
    },
  },
]
