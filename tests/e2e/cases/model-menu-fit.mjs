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

async function captureDpr2(params) {
  const { driver, width, height, name } = params

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(name)}`)
  await driver.setViewport(width, height)
  await driver.waitFor('window.devicePixelRatio === 1', 10_000, 'the DPR 1 restore')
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
 * Every row shows one final price. The struck list and the chip stay on the card.
 */
async function assertRowPrices(driver, label) {
  const rows = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-model-menu] [data-model-title]')].map((title) => {
      const row = title.closest('button')
      const slots = row === null ? [] : [...row.querySelectorAll('[data-price-slot]')]
      const struck = row === null
        ? []
        : [...row.querySelectorAll('.line-through')].map((node) => node.textContent.trim())
      const chips = row === null
        ? []
        : [...row.querySelectorAll('span')]
            .map((node) => node.textContent.trim())
            .filter((text) => text.endsWith('% off'))
      return {
        title: title.textContent.trim(),
        prices: slots.map((node) => node.textContent.trim()),
        struck,
        chips,
      }
    })
  })()`)

  const broken = rows.filter((row) => {
    return row.prices.length !== 1 || row.struck.length > 0 || row.chips.length > 0
  })

  if (broken.length > 0) {
    throw new Error(`${label}: rows without one final price ${JSON.stringify(broken)}`)
  }

  console.log(`# model rows ${label} ${JSON.stringify(rows.map((row) => row.prices))}`)
}

async function readModelCard(driver, kind) {
  return driver.evaluate(`(() => {
    const card = document.querySelector(
      '[data-model-chip][data-demo-model-trigger="${kind}"][aria-expanded="true"]',
    )
    if (card === null) return null
    return {
      text: card.innerText.trim(),
      hasList: card.querySelector('.line-through') !== null,
      hasChip: [...card.querySelectorAll('span')].some((node) => {
        return node.textContent.trim().endsWith('% off')
      }),
    }
  })()`)
}

/**
 * Width must not move between open, prices loaded and a typed query.
 */
async function assertStableWidth(params) {
  const { driver, label, kind, query, width, height, shotName } = params
  const open = await menuWidth(driver)

  if (open === null) {
    throw new Error(`${label}: the menu is not open`)
  }

  await sleep(SETTLE_MS)

  const settled = await menuWidth(driver)

  await assertTitlesFit(driver, `${label} after prices`)
  await assertRowPrices(driver, label)

  const card = await readModelCard(driver, kind)

  if (card === null) {
    throw new Error(`${label}: the model card is missing`)
  }

  if (card.hasList !== card.hasChip) {
    throw new Error(`${label}: the model card list and chip disagree ${JSON.stringify(card)}`)
  }

  console.log(`# model card ${label} ${JSON.stringify(card)}`)

  await captureDpr2({ driver, width, height, name: shotName })

  await driver.typeInto(SEARCH_INPUT, query)
  await sleep(TYPE_DELAY_MS)

  const typed = await menuWidth(driver)

  await assertTitlesFit(driver, `${label} after typing "${query}"`)

  console.log(`# model menu width ${label} ${JSON.stringify({ open, settled, typed })}`)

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
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openMenu(driver, IMAGE_CHIP)
  await assertTitlesFit(driver, 'image model menu')
  await assertStableWidth({
    driver,
    label: 'image model menu',
    kind: 'image',
    query: 'seedream',
    width,
    height,
    shotName: `models-image-menu-fits-${String(width)}`,
  })
}

async function videoMenuFits(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openMenu(driver, VIDEO_CHIP)
  await assertTitlesFit(driver, 'video model menu')
  await assertStableWidth({
    driver,
    label: 'video model menu',
    kind: 'video',
    query: 'seedance',
    width,
    height,
    shotName: `models-video-menu-fits-${String(width)}`,
  })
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
