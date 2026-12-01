import { gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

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

async function enterTool(driver, tool) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function pass13ShotsCase(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await openApp(context)
  await dpr2(driver)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await delay(800)
  await driver.captureScreenshot('pass13-generate')

  await enterTool(driver, 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )
  await delay(500)
  await driver.captureScreenshot('pass13-tool')
}

export const widths = [1440]

export const globs = ['src/features/image-generator/**']

export const pass13ShotsCases = [
  {
    name: 'shots/pass13',
    run: pass13ShotsCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
