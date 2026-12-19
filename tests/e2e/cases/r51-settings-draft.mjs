import { clickLabelPrefix, openApp, resetLocal, waitForToastsToClear } from '../lib/dom.mjs'
import { appliedGlassLevel, readIsLinux } from '../lib/glass-platform.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 15_000
const ENGINE_DEVICE_ROUTE = '/api/settings/engine-device'
const GLASS_STORE = STORAGE_KEYS.glassLevel
const GLASS_LABELS = {
  full: 'Full',
  light: 'Light',
  off: 'Off',
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/settings/**',
  'src/features/updates/**',
  'src/lib/glass-store.ts',
  'src/ui/ConfirmDialog.tsx',
  'src/ui/SegmentedControl.tsx',
  'src/ui/OptionPopover.tsx',
]

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function glassGroupExpression() {
  return `[...document.querySelectorAll('[role="tablist"]')].find((node) => {
    const labels = [...node.querySelectorAll('[role="tab"]')].map((tab) => tab.innerText.trim())
    return labels.includes('Light') && labels.includes('Off') &&
      labels.every((label) => label === 'Full' || label === 'Light' || label === 'Off')
  })`
}

function selectedGlassExpression() {
  return `(() => {
    const group = ${glassGroupExpression()}
    if (group === undefined) return null
    const selected = [...group.querySelectorAll('[role="tab"]')].find((tab) => {
      return tab.getAttribute('aria-selected') === 'true'
    })
    return selected === undefined ? null : selected.innerText.trim()
  })()`
}

function engineTriggerExpression() {
  return `document.querySelector('[data-engine-section] button[aria-label^="Device:"]')`
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitSettingsOpen(driver) {
  await driver.waitFor(
    `(() => {
      const section = document.querySelector('[data-engine-section]')
      const group = ${glassGroupExpression()}
      return section !== null &&
        section.getClientRects().length > 0 &&
        group !== undefined &&
        group.getClientRects().length > 0
    })()`,
    WAIT_MS,
    'the settings draft controls',
  )
}

async function scrollControlsIntoView(driver) {
  await driver.evaluate(`(() => {
    const section = document.querySelector('[data-engine-section]')
    if (section !== null) {
      section.scrollIntoView({ block: 'center' })
    }
  })()`)
}

async function clickGlass(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const group = ${glassGroupExpression()}
    if (group === undefined) return false
    const tab = [...group.querySelectorAll('[role="tab"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (tab === undefined) return false
    tab.click()
    return true
  })()`)

  assert(clicked, `No visible glass tab ${label}`)
}

async function waitSelectedGlass(driver, label) {
  await driver.waitFor(
    `${selectedGlassExpression()} === ${JSON.stringify(label)}`,
    WAIT_MS,
    `the selected glass level ${label}`,
  )
}

async function clickEngineTrigger(driver) {
  const clicked = await driver.evaluate(`(() => {
    const node = ${engineTriggerExpression()}
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No visible engine device trigger')
}

async function pickEngine(driver, label) {
  await clickEngineTrigger(driver)
  await driver.waitFor(
    `[...document.querySelectorAll('[role="radiogroup"][aria-label="Device"]')].some((node) => {
      return node.getClientRects().length > 0
    })`,
    WAIT_MS,
    'the engine device options',
  )

  const clicked = await driver.evaluate(`(() => {
    const group = [...document.querySelectorAll('[role="radiogroup"][aria-label="Device"]')].find((node) => {
      return node.getClientRects().length > 0
    })
    if (group === undefined) return false
    const option = [...group.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  assert(clicked, `No engine device option ${label}`)
  await waitEngineLabel(driver, `Device: ${label}`)
}

async function waitEngineLabel(driver, label) {
  await driver.waitFor(
    `${engineTriggerExpression()}?.getAttribute('aria-label') === ${JSON.stringify(label)}`,
    WAIT_MS,
    `the engine device label ${label}`,
  )
}

async function readEngineLabel(driver) {
  return driver.evaluate(`${engineTriggerExpression()}?.getAttribute('aria-label') ?? null`)
}

async function readAppliedGlass(driver) {
  return driver.evaluate('document.documentElement.dataset.glass ?? null')
}

async function readStoredGlass(driver) {
  return driver.evaluate(`(() => {
    const raw = localStorage.getItem(${JSON.stringify(GLASS_STORE)})
    if (raw === null) return null
    return JSON.parse(raw).state?.level ?? null
  })()`)
}

async function readServerEngineDevice(server) {
  const setting = await server.api(ENGINE_DEVICE_ROUTE)

  return setting.device
}

function engineDeviceWrites(requests) {
  return requests.filter((request) => {
    return request.method !== 'GET'
  })
}

function assertNoEngineDeviceWrite(requests, phase) {
  const writes = engineDeviceWrites(requests)

  assert(
    writes.length === 0,
    `Engine device wrote to the server before Save (${phase}): ${JSON.stringify(writes)}`,
  )
}

async function clickSettingsControl(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.innerText.includes('Settings')
    })
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)} && !node.disabled
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `No enabled ${label} button in Settings`)
}

async function clickSettingsClose(driver) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.innerText.includes('Settings')
    })
    if (dialog === undefined) return false
    const button = dialog.querySelector('button[aria-label="Close"]')
    if (button === null) return false
    button.click()
    return true
  })()`)

  assert(clicked, 'No Settings close button')
}

async function waitSettingsClosed(driver) {
  await driver.waitFor(
    `![...document.querySelectorAll('[role="dialog"]')].some((node) => node.getClientRects().length > 0)`,
    WAIT_MS,
    'the settings modal to close',
  )
}

async function waitDiscardDialog(driver) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
      const text = node.innerText
      const buttons = [...node.querySelectorAll('button')].map((button) => button.innerText.trim())
      return text.includes('Discard changes?') &&
        buttons.includes('Discard') &&
        buttons.includes('Keep editing')
    })`,
    WAIT_MS,
    'the discard confirm dialog',
  )
}

async function clickDiscardAction(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.innerText.includes('Discard changes?')
    })
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `No ${label} button in the discard dialog`)
}

async function waitDiscardClosed(driver) {
  await driver.waitFor(
    `![...document.querySelectorAll('[role="dialog"]')].some((node) => node.innerText.includes('Discard changes?'))`,
    WAIT_MS,
    'the discard dialog to close',
  )
}

async function openSettings(driver) {
  await clickLabelPrefix(driver, 'Settings')
  await waitSettingsOpen(driver)
  await scrollControlsIntoView(driver)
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

async function settingsDraftCase(context) {
  const { driver, server } = context
  const engineRequests = []
  const stopEngineTracking = driver.on('Network.requestWillBeSent', (params) => {
    const request = params.request

    if (request === undefined) {
      return
    }

    const url = String(request.url ?? '')

    if (!url.includes(ENGINE_DEVICE_ROUTE)) {
      return
    }

    engineRequests.push({ method: String(request.method ?? 'GET'), url })
  })

  await openApp(context)
  await resetLocal(driver, [GLASS_STORE])

  const isLinux = await readIsLinux(driver)
  const initialLevel = isLinux ? 'light' : 'full'
  const draftLevel = isLinux ? 'off' : 'light'
  const initialLabel = GLASS_LABELS[initialLevel]
  const draftLabel = GLASS_LABELS[draftLevel]
  const initialAppliedExpected = appliedGlassLevel(initialLevel, isLinux)
  const draftApplied = appliedGlassLevel(draftLevel, isLinux)

  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(initialAppliedExpected)}`,
    WAIT_MS,
    'the initial applied glass level',
  )
  await openSettings(driver)

  const initialGlass = await driver.evaluate(selectedGlassExpression())
  const initialApplied = await readAppliedGlass(driver)
  const initialDevice = await readEngineLabel(driver)
  const initialStored = await readStoredGlass(driver)

  assert(initialGlass === initialLabel, `Initial glass selection is ${String(initialGlass)}`)
  assert(
    initialApplied === initialAppliedExpected,
    `Initial applied glass is ${String(initialApplied)}`,
  )
  assert(initialDevice === 'Device: Auto', `Initial device label is ${String(initialDevice)}`)
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Initial server engine device is not auto',
  )
  assertNoEngineDeviceWrite(engineRequests, 'settings open')

  await clickGlass(driver, draftLabel)
  await waitSelectedGlass(driver, draftLabel)
  await pickEngine(driver, 'CPU')

  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(draftApplied)}`,
    WAIT_MS,
    'the live glass preview',
  )

  assert(
    (await driver.evaluate(selectedGlassExpression())) === draftLabel,
    'Draft glass selection did not show the preview level',
  )
  assert(
    (await readEngineLabel(driver)) === 'Device: CPU',
    'Draft engine selection did not show CPU',
  )
  assert(
    (await readStoredGlass(driver)) === initialStored,
    'Live glass preview wrote to localStorage before Save',
  )
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Draft engine device reached the server before Save',
  )
  assertNoEngineDeviceWrite(engineRequests, 'draft change')
  await scrollControlsIntoView(driver)
  await captureDpr2(context, driver, 'r51-settings-draft-live')

  await clickSettingsClose(driver)
  await waitDiscardDialog(driver)
  await captureDpr2(context, driver, 'r51-settings-draft-discard')
  await captureDpr2(context, driver, 'settings-discard-confirm')

  await clickDiscardAction(driver, 'Keep editing')
  await waitDiscardClosed(driver)

  assert(
    (await driver.evaluate(selectedGlassExpression())) === draftLabel,
    'Keep editing dropped the glass preview',
  )
  assert(
    (await readAppliedGlass(driver)) === draftApplied,
    'Keep editing dropped the applied glass level',
  )
  assert((await readEngineLabel(driver)) === 'Device: CPU', 'Keep editing dropped the device draft')
  assert(
    (await readStoredGlass(driver)) === initialStored,
    'Keep editing persisted the glass preview',
  )
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Keep editing sent the engine draft to the server',
  )
  assertNoEngineDeviceWrite(engineRequests, 'keep editing')

  await driver.pressKey('Escape')
  await waitDiscardDialog(driver)
  await clickDiscardAction(driver, 'Discard')
  await waitSettingsClosed(driver)

  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(initialApplied)}`,
    WAIT_MS,
    'the saved glass level after discard',
  )

  assert((await readStoredGlass(driver)) === initialStored, 'Discard persisted the glass preview')
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Discard changed the server engine device',
  )
  assertNoEngineDeviceWrite(engineRequests, 'discard')

  await openSettings(driver)
  await waitEngineLabel(driver, initialDevice)

  assert(
    (await driver.evaluate(selectedGlassExpression())) === initialGlass,
    'Discard kept the glass draft',
  )
  assert(
    (await readAppliedGlass(driver)) === initialApplied,
    'Discard kept the applied glass preview',
  )
  assert((await readEngineLabel(driver)) === initialDevice, 'Discard kept the engine device draft')
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Reopen after discard loaded a changed server device',
  )
  assertNoEngineDeviceWrite(engineRequests, 'reopen after discard')
  await scrollControlsIntoView(driver)
  await captureDpr2(context, driver, 'r51-settings-draft-discarded')

  await clickGlass(driver, draftLabel)
  await waitSelectedGlass(driver, draftLabel)
  await pickEngine(driver, 'CPU')
  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(draftApplied)}`,
    WAIT_MS,
    'the live glass preview before save',
  )
  await waitSaveEnabled(driver)
  assert(
    (await readStoredGlass(driver)) === initialStored,
    'Glass preview persisted before the Save click',
  )
  assert(
    (await readServerEngineDevice(server)) === 'auto',
    'Engine device reached the server before the Save click',
  )
  assertNoEngineDeviceWrite(engineRequests, 'draft before save')
  await clickSettingsControl(driver, 'Save')

  await driver.waitFor(
    `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
      return node.innerText.includes('Settings saved')
    })`,
    WAIT_MS,
    'the settings saved toast',
  )

  assert((await readServerEngineDevice(server)) === 'cpu', 'Save did not persist CPU on the server')
  assert(
    (await readStoredGlass(driver)) === draftLevel,
    'Save did not persist the glass level right away',
  )
  const writes = engineDeviceWrites(engineRequests)

  assert(
    writes.length === 1 && writes[0].method === 'PUT',
    `Save did not send exactly one engine device PUT: ${JSON.stringify(writes)}`,
  )

  await clickSettingsClose(driver)
  await waitSettingsClosed(driver)
  await openSettings(driver)
  await waitEngineLabel(driver, 'Device: CPU')

  assert(
    (await driver.evaluate(selectedGlassExpression())) === draftLabel,
    'Saved glass level was not kept',
  )
  assert((await readAppliedGlass(driver)) === draftApplied, 'Saved glass was not applied')
  assert((await readStoredGlass(driver)) === draftLevel, 'Saved glass level was not persisted')
  assert((await readEngineLabel(driver)) === 'Device: CPU', 'Saved engine device was not kept')
  assert(
    (await readServerEngineDevice(server)) === 'cpu',
    'Reopen after Save loaded the wrong server engine device',
  )
  assert(
    engineDeviceWrites(engineRequests).length === 1,
    'Reopen after Save sent an extra engine device write',
  )

  await captureDpr2(context, driver, 'r51-settings-draft-saved')
  stopEngineTracking()
}

export const r51SettingsDraftCases = [
  {
    name: 'r51/settings-draft',
    run: settingsDraftCase,
    needsSeed: false,
    fresh: true,
  },
]
