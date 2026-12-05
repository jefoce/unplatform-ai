import { gotoTab, openApp } from '../lib/dom.mjs'
import { readIsLinux } from '../lib/glass-platform.mjs'
import { withLinuxPlatform } from '../lib/linux-agent.mjs'
import { paintedLuminanceExpression } from '../lib/luminance.mjs'

const WAIT_MS = 30_000

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function openImagePicker(driver) {
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-model-chip]')`,
    WAIT_MS,
    'the image model chip',
  )
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the model picker',
  )
}

async function menuPanelCase(context) {
  const { driver, width } = context

  await context.fixture('savedImage')

  await withLinuxPlatform(context, async () => {
    await openApp(context)

    assert(await readIsLinux(driver), 'the Linux user agent did not set the Linux platform')

    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar] [data-model-chip]')`,
      WAIT_MS,
      'the image model chip',
    )
    await driver.captureScreenshot(`linux-panel-${String(width)}`)

    await openImagePicker(driver)

    const panel = await driver.evaluate(
      paintedLuminanceExpression('[data-landmark="prompt-bar-surface"]'),
    )
    const popover = await driver.evaluate(
      paintedLuminanceExpression('[data-radix-popper-content-wrapper] > *'),
    )
    const icon = await driver.evaluate(
      paintedLuminanceExpression('[data-radix-popper-content-wrapper] [data-model-icon]'),
    )

    assert(panel !== null && popover !== null, 'the popover or the panel is missing')
    assert(icon !== null, 'the model icon tile is missing')

    console.log(
      `# linux menu luminance panel=${String(panel)} popover=${String(popover)} icon=${String(icon)}`,
    )

    await driver.captureScreenshot(`linux-menu-panel-${String(width)}`)

    // The popover sits one step above the panel, the icon one step above it.
    assert(popover > panel, `popover ${String(popover)} is not above the panel ${String(panel)}`)
    assert(icon > popover, `model icon ${String(icon)} is not above the popover ${String(popover)}`)
  })
}

export const widths = [1440, 2560]

export const globs = [
  'src/app/globals.css',
  'src/ui/menu-surface.ts',
  'src/ui/Tooltip.tsx',
  'src/ui/Popover.tsx',
]

export const linuxMenuShotCases = [
  {
    name: 'linux/menu-panel',
    run: menuPanelCase,
  },
]
