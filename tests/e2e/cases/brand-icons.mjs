import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const DPR_WAIT_MS = 10_000
const IMAGE_CHIP = '[data-demo-model-trigger="image"]'
const VIDEO_CHIP = '[data-demo-model-trigger="video"]'

async function openMenu(driver, chip) {
  await driver.click(chip)
  await driver.waitFor(
    `window.__e2e.all('[data-demo-model]').length > 0`,
    WAIT_MS,
    'the model menu rows',
  )
}

async function closeMenu(driver) {
  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await driver.waitFor(
    `!window.__e2e.exists('[role="menu"], [data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the menu to close',
  )
}

async function shot(driver, width, name) {
  await driver.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await driver.waitFor(`window.devicePixelRatio === 2`, DPR_WAIT_MS, 'the DPR 2 viewport')

  const file = await driver.captureScreenshot(name)

  await driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)

  return file
}

/**
 * DPR 2 shots of the image and video model menus. Neutral icons show when no brand file ships.
 */
async function brandIconMenus(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openMenu(driver, IMAGE_CHIP)
  console.log(`# screenshot ${await shot(driver, width, 'brand-icons-image')}`)
  await closeMenu(driver)

  await gotoTab(driver, 'Video')
  await openMenu(driver, VIDEO_CHIP)
  console.log(`# screenshot ${await shot(driver, width, 'brand-icons-video')}`)
  await closeMenu(driver)
}

export const widths = [1440]

export const globs = [
  'public/brand-icons/**',
  'src/core/brands.ts',
  'src/features/shared/ModelIcon.tsx',
  'src/features/shared/reuse-swap.ts',
]

export const cases = [
  {
    name: 'brand-icons/menus',
    run: brandIconMenus,
    needsSeed: false,
    fresh: true,
  },
]
