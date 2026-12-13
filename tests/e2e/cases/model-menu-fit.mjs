import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const SETTLE_MS = 2000
const TYPE_DELAY_MS = 300
const WIDTH_TOLERANCE_PX = 0.5
const IMAGE_CHIP = '[data-demo-model-trigger="image"]'
const VIDEO_CHIP = '[data-demo-model-trigger="video"]'
const SEARCH_INPUT = '[aria-label="Search models"]'

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/model/**',
  'src/core/pricing/**',
  'src/core/presets/**',
  'src/ui/Price.tsx',
]

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function openMenu(driver, chip) {
  await driver.mouseClick(chip)
  await driver.waitFor(
    `window.__e2e.exists('[data-model-menu] [data-model-title]')`,
    WAIT_MS,
    'the model menu rows',
  )
}

async function menuWidth(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector('[data-model-menu]')
    return node === null ? null : node.getBoundingClientRect().width
  })()`)
}

async function assertTitlesFit(driver, label) {
  const count = await driver.evaluate(
    `window.__e2e.all('[data-model-menu] [data-model-title]').length`,
  )

  if (count === 0) {
    throw new Error(`${label}: the menu showed no model rows`)
  }

  const truncated = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-model-menu] [data-model-title]')]
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.textContent)
  })()`)

  if (truncated.length > 0) {
    throw new Error(`${label}: truncated titles ${truncated.join(', ')}`)
  }
}

/**
 * Width must not move between open, prices loaded and a typed query.
 */
async function assertStableWidth(driver, label, query) {
  const open = await menuWidth(driver)

  if (open === null) {
    throw new Error(`${label}: the menu is not open`)
  }

  await sleep(SETTLE_MS)

  const settled = await menuWidth(driver)

  await assertTitlesFit(driver, `${label} after prices`)

  await driver.typeInto(SEARCH_INPUT, query)
  await sleep(TYPE_DELAY_MS)

  const typed = await menuWidth(driver)

  await assertTitlesFit(driver, `${label} after typing "${query}"`)

  for (const [phase, value] of [
    ['settled', settled],
    ['typed', typed],
  ]) {
    if (Math.abs(value - open) > WIDTH_TOLERANCE_PX) {
      throw new Error(
        `${label}: ${phase} width ${value} differs from open ${open} by more than ${WIDTH_TOLERANCE_PX}px`,
      )
    }
  }
}

async function imageMenuFits(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openMenu(driver, IMAGE_CHIP)
  await assertTitlesFit(driver, 'image model menu')
  await assertStableWidth(driver, 'image model menu', 'seedream')
}

async function videoMenuFits(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openMenu(driver, VIDEO_CHIP)
  await assertTitlesFit(driver, 'video model menu')
  await assertStableWidth(driver, 'video model menu', 'seedance')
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
