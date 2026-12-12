import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const IMAGE_CHIP = '[data-demo-model-trigger="image"]'
const VIDEO_CHIP = '[data-demo-model-trigger="video"]'

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/model/**',
  'src/core/pricing/**',
  'src/core/presets/**',
  'src/ui/Price.tsx',
]

async function openMenu(driver, chip) {
  await driver.mouseClick(chip)
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model] [data-model-title]')`,
    WAIT_MS,
    'the model menu rows',
  )
}

async function assertTitlesFit(driver, label) {
  const count = await driver.evaluate(
    `window.__e2e.all('[data-demo-model] [data-model-title]').length`,
  )

  if (count === 0) {
    throw new Error(`${label}: the menu showed no model rows`)
  }

  const truncated = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-demo-model] [data-model-title]')]
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.textContent)
  })()`)

  if (truncated.length > 0) {
    throw new Error(`${label}: truncated titles ${truncated.join(', ')}`)
  }
}

async function imageMenuFits(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openMenu(driver, IMAGE_CHIP)
  await assertTitlesFit(driver, 'image model menu')
}

async function videoMenuFits(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openMenu(driver, VIDEO_CHIP)
  await assertTitlesFit(driver, 'video model menu')
}

export const cases = [
  {
    name: 'models/image-menu-fits',
    run: imageMenuFits,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'models/video-menu-fits',
    run: videoMenuFits,
    needsSeed: false,
    fresh: true,
  },
]
