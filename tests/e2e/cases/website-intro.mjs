import { openApp } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const INTRO_TEXT = 'See what you can build with Unplatform'
const APP_READY =
  "window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')"
const INTRO_TOAST = `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => node.innerText.includes(${JSON.stringify(INTRO_TEXT)}))`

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
]

export const websiteIntroCases = [
  {
    name: 'models/website-intro-once',
    run: introOnce,
    needsSeed: false,
    fresh: true,
  },
]
