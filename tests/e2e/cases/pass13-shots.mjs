import {
  clickLabelPrefix,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MODEL_CHIP = '[data-image-prompt-bar] [data-model-chip]'
const MODEL_MENU = '[data-radix-popper-content-wrapper]'
const MODEL_ROW = `${MODEL_MENU} button[data-demo-model]:not([disabled])`

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function dpr2(driver) {
  await driver.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await delay(500)
}

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
}

async function closeOverlay(driver) {
  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
}

/**
 * Presses Escape and waits until no popover or dialog remains.
 */
async function closeOverlays(driver) {
  await closeOverlay(driver)
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MODEL_MENU)}) && !window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the open popovers and dialogs to close',
  )
}

/**
 * Clicks the image model chip until it reports expanded, then waits
 * for an enabled model row.
 */
async function openModelMenu(driver) {
  await driver.waitFor(
    `(() => {
      const chip = window.__e2e.all(${JSON.stringify(MODEL_CHIP)}).find((node) => node.getClientRects().length > 0)
      if (chip === undefined) return false
      if (chip.getAttribute('aria-expanded') === 'true') return true
      chip.click()
      return false
    })()`,
    WAIT_MS,
    'the image model menu',
  )
  await driver.waitFor(
    `window.__e2e.all(${JSON.stringify(MODEL_ROW)}).some((node) => node.getClientRects().length > 0)`,
    WAIT_MS,
    'an enabled model row',
  )
}

async function enterTool(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await driver.click('[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the tool bar',
  )
}

async function maskShot(context) {
  const { driver, server } = context
  const record = await seedImage(server, `pass13 mask ${String(Date.now())}`)

  try {
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'keep the subject')
    await driver.clickLabel('Mask')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
      WAIT_MS,
      'a generation tile',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask reference card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(`window.__e2e.exists('[data-mask-editor]')`, WAIT_MS, 'the mask editor')
    await shoot(driver, 'pass13-mask')
  } finally {
    await fetch(`${server.baseUrl}/api/images/${record.id}`, {
      method: 'DELETE',
      headers: { cookie: `upai_session=${server.token}` },
    })
  }
}

async function paletteShots(context) {
  const { driver } = context

  try {
    await context.fixture('savedImage')
    await openApp(context)
    await dpr2(driver)

    await gotoTab(driver, 'Image')
    await setPrompt(driver, 'A quiet cabin above the fog at dawn')
    await delay(800)
    await shoot(driver, 'pass13-generate')

    await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)
    await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
    await shoot(driver, 'pass13-jobs')
    await closeOverlays(driver)

    await openModelMenu(driver)
    await shoot(driver, 'pass13-menu')
    await closeOverlays(driver)

    await clickLabelPrefix(driver, 'Settings')
    await driver.waitFor(`window.__e2e.exists('[data-endpoint-row]')`, WAIT_MS, 'the settings rows')
    await shoot(driver, 'pass13-settings')
    await closeOverlay(driver)

    await openImagePicker(driver)
    await waitPicker(driver)
    await shoot(driver, 'pass13-picker')
    await driver.clickLabel('Close picker')

    await gotoTab(driver, 'Video')
    await delay(800)
    await shoot(driver, 'pass13-video')

    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await tileClick(driver, 'Open image details')
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
    await shoot(driver, 'pass13-viewer')

    await driver.click('[aria-label="Copy prompt"]')
    await driver.waitFor(`window.__e2e.exists('[data-sonner-toast]')`, WAIT_MS, 'the toast')
    await delay(700)
    await shoot(driver, 'pass13-toast')
    await closeOverlay(driver)

    await enterTool(driver)
    await delay(500)
    await shoot(driver, 'pass13-tool')

    await maskShot(context)
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride')
  }
}

export const widths = [1440]

export const globs = ['src/app/globals.css', 'src/ui/**', 'src/features/**']

export const pass13ShotsCases = [
  {
    name: 'shots/pass13',
    run: paletteShots,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
