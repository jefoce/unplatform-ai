import { openApp } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
// The invitation replaces the old Flows pitch. The action keeps the #flows-title anchor.
const INTRO_TEXT = 'New here? Take a short tour of the tools and what the app can do.'
const APP_READY =
  "window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')"
const INTRO_TOAST = `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => node.innerText.includes(${JSON.stringify(INTRO_TEXT)}))`
const TOAST_ACTION = '[data-sonner-toast] [data-button][data-action]'

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function storedIntro(driver) {
  return driver.evaluate(`localStorage.getItem(${JSON.stringify(STORAGE_KEYS.websiteIntroShown)})`)
}

async function hasIntroToast(driver) {
  return driver.evaluate(INTRO_TOAST)
}

function actionBackground() {
  return `(() => {
    const action = document.querySelector(${JSON.stringify(TOAST_ACTION)})
    return action === null ? null : getComputedStyle(action).backgroundColor
  })()`
}

function actionFocused() {
  return `(() => {
    const action = document.querySelector(${JSON.stringify(TOAST_ACTION)})
    return document.activeElement === action
  })()`
}

async function introFocus(context) {
  const { driver, server } = context

  await openApp(context)
  await driver.navigate(`${server.baseUrl}/?website-intro=1`)
  await driver.waitFor(APP_READY, WAIT_MS, 'the app after the requested boot')
  await driver.waitFor(INTRO_TOAST, WAIT_MS, 'the first-open toast')

  const before = await driver.evaluate(actionBackground())

  if (before === null) {
    throw new Error('The first-open toast has no action button')
  }

  if (before !== 'rgba(0, 0, 0, 0)') {
    throw new Error(`The toast action is painted before focus: ${String(before)}`)
  }

  let focused = false

  for (let index = 0; index < 80 && !focused; index += 1) {
    await driver.pressKey('Tab')
    focused = await driver.evaluate(actionFocused())
  }

  if (!focused) {
    throw new Error('Tab never reached the toast action')
  }

  const after = await driver.evaluate(actionBackground())

  if (after === null || after === 'rgba(0, 0, 0, 0)') {
    throw new Error('The toast action shows no focus background')
  }
}

async function introOnce(context) {
  const { driver, server } = context

  await openApp(context)
  await sleep(1000)

  if ((await storedIntro(driver)) !== null) {
    throw new Error('The first-open key was set before the toast was requested')
  }

  if (await hasIntroToast(driver)) {
    throw new Error('The first-open toast showed in an e2e build without a request')
  }

  await driver.navigate(`${server.baseUrl}/?website-intro=1`)
  await driver.waitFor(APP_READY, WAIT_MS, 'the app after the requested boot')
  await driver.waitFor(INTRO_TOAST, WAIT_MS, 'the first-open toast')

  if ((await storedIntro(driver)) === null) {
    throw new Error('The first-open key was not set when the toast showed')
  }

  await driver.reload()
  await driver.waitFor(APP_READY, WAIT_MS, 'the app after the second boot')
  await sleep(2000)

  if (await hasIntroToast(driver)) {
    throw new Error('The first-open toast came back on the second boot')
  }
}

export const widths = [1440]

export const globs = [
  'src/features/updates/**',
  'src/features/studio/Studio.tsx',
  'src/lib/storage-keys.ts',
  'src/app/api/health/**',
  'src/app/layout.tsx',
]

export const websiteIntroCases = [
  {
    name: 'models/website-intro-once',
    run: introOnce,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'website-intro/action-focus',
    run: introFocus,
    needsSeed: false,
    fresh: true,
  },
]
