import {
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const APP_READY = `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`
const IMAGE_READY = `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) [data-image-prompt-bar]')`
const VIDEO_READY = `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) [data-generator-panel]')`

async function assertNoErrorBoundary(driver, surface) {
  const hasBoundary = await driver.evaluate(`window.__e2e.exists('[data-error-report]')`)

  if (!hasBoundary) {
    return
  }

  const message = await driver.evaluate(
    `document.querySelector('[data-error-message]')?.textContent ?? ''`,
  )

  throw new Error(`Error boundary on ${surface}: ${String(message)}`)
}

async function collectViolations(driver, into) {
  const found = await driver.evaluate('window.__cspViolations ?? []')

  into.push(...found)
}

async function loadRoute(context, route, ready, surface, violations) {
  const { driver, server } = context

  await driver.navigate(`${server.baseUrl}${route}`)
  await driver.waitFor(APP_READY, WAIT_MS, `the app on ${surface}`)
  await driver.waitFor(ready, WAIT_MS, surface)
  await driver.waitForIdle()
  await collectViolations(driver, violations)
  await assertNoErrorBoundary(driver, surface)
}

async function openViewer(context, violations) {
  const { driver } = context

  await loadRoute(context, '/?tab=image', IMAGE_READY, 'the image tab', violations)
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open image details"]').length > 0`,
    WAIT_MS,
    'the image history tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await driver.waitForIdle()
  await collectViolations(driver, violations)
  await assertNoErrorBoundary(driver, 'the viewer')
}

async function openCleanUp(context, violations) {
  const { driver } = context

  await driver.evaluate(`(() => {
    const button = document.querySelector('[role="dialog"] [aria-label="Tools"]')
    if (button !== null) button.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Clean up')`,
    WAIT_MS,
    'the clean up menu item',
  )
  await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => {
      return node.innerText.trim() === 'Clean up'
    })
    if (item !== undefined) item.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-clean-up-editor]')`,
    WAIT_MS,
    'the clean up editor',
  )
  await driver.waitForIdle()
  await collectViolations(driver, violations)
  await assertNoErrorBoundary(driver, 'tool mode')
}

async function openMask(context, violations) {
  const { driver } = context

  await loadRoute(context, '/?tab=image', IMAGE_READY, 'the image tab before the mask', violations)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
  await setPrompt(driver, 'paint the subject')
  await driver.clickLabel('Mask')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    WAIT_MS,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask reference card',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists('[data-mask-editor]')`, WAIT_MS, 'the mask editor')
  await driver.waitForIdle()
  await collectViolations(driver, violations)
  await assertNoErrorBoundary(driver, 'the mask editor')
}

async function run(context) {
  const { driver } = context
  const violations = []

  await context.fixture('savedImage')
  await openApp(context)
  await driver.reload()
  await driver.waitFor(APP_READY, WAIT_MS, 'the app after reload')
  await driver.waitForIdle()
  await collectViolations(driver, violations)
  await assertNoErrorBoundary(driver, 'the first load')

  await loadRoute(context, '/?tab=image', IMAGE_READY, 'the image tab', violations)
  await loadRoute(context, '/?tab=video', VIDEO_READY, 'the video tab', violations)
  await openViewer(context, violations)
  await openCleanUp(context, violations)
  await openMask(context, violations)

  if (violations.length > 0) {
    throw new Error(`CSP violations: ${JSON.stringify(violations)}`)
  }

  const policy = await driver.evaluate(
    `fetch('/', { credentials: 'include' }).then((response) => response.headers.get('content-security-policy'))`,
  )

  for (const expected of ["'nonce-", "frame-ancestors 'none'"]) {
    if (typeof policy !== 'string' || !policy.includes(expected)) {
      throw new Error(`Missing ${expected} in the / policy: ${String(policy)}`)
    }
  }

  if (policy.split('frame-ancestors').length !== 2) {
    throw new Error(`The / policy has more than one CSP header: ${String(policy)}`)
  }

  const apiPolicy = await driver.evaluate(
    `fetch('/api/health', { credentials: 'include' }).then((response) => response.headers.get('content-security-policy'))`,
  )

  if (typeof apiPolicy !== 'string' || !apiPolicy.includes("frame-ancestors 'none'")) {
    throw new Error(`Missing frame-ancestors in the API policy: ${String(apiPolicy)}`)
  }
}

export const widths = [1440]

export const globs = ['src/app/**']

export const cspCases = [
  {
    name: 'csp/no-securitypolicyviolation',
    run,
    needsSeed: false,
  },
]
