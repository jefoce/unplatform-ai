import { gotoTab, openApp, pickerTab, setPrompt, waitPicker } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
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

async function clickVisible(driver, selector) {
  const clicked = await driver.evaluate(`(() => {
    const nodes = window.__e2e.all(${JSON.stringify(selector)})
    const node = nodes.find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`Nothing visible matches ${selector}`)
  }
}

async function enterTool(driver, panel, tool) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function promptShot(context) {
  const { driver } = context
  await openApp(context)
  await dpr2(driver)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await delay(800)
  await driver.captureScreenshot('pass12-prompt-chips')
}

async function selectedShot(context) {
  const { driver, server } = context
  const record = await seedImage(server, `pass12 selected ${String(Date.now())}`)

  await gotoTab(driver, 'Image')
  await enterTool(driver, '[data-image-prompt-bar]', 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )
  await driver.captureScreenshot('pass12-empty-slot')

  await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label]').some((node) => node.getAttribute('aria-label') === ${JSON.stringify(`Use ${record.preset.title} generation`)})`,
    WAIT_MS,
    'the saved image',
  )
  await driver.clickLabel(`Use ${record.preset.title} generation`)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-tool-bar-input-thumb]')`,
    WAIT_MS,
    'the selected thumb',
  )
  await delay(500)
  await driver.captureScreenshot('pass12-selected-row')
}

async function videoPickerShot(context) {
  const { driver } = context
  await gotoTab(driver, 'Video')
  await enterTool(driver, '[data-generator-panel]', 'remove_background')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode] [data-tool-bar-input]')`,
    WAIT_MS,
    'the video tool input',
  )
  await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
  await waitPicker(driver)
  await delay(500)
  await driver.captureScreenshot('pass12-video-picker')
  await driver.clickLabel('Close picker')
}

async function pass12ShotsCase(context) {
  try {
    await context.fixture('savedImage')
    await context.fixture('savedVideo')
    await promptShot(context)
    await selectedShot(context)
    await videoPickerShot(context)
  } finally {
    await context.driver.send('Emulation.clearDeviceMetricsOverride')
  }
}

export const widths = [1440]

export const globs = [
  'src/features/history/details/**',
  'src/features/image-generator/**',
  'src/features/generator/**',
]

export const pass12ShotsCases = [
  {
    name: 'shots/pass12',
    run: pass12ShotsCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
