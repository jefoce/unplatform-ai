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

async function menuLayout(driver) {
  return driver.evaluate(`(() => {
    const menu = document.querySelector('[data-model-menu]')
    if (menu === null) return null
    return {
      width: Math.round(menu.getBoundingClientRect().width * 10) / 10,
      titles: [...menu.querySelectorAll('[data-model-title]')].map((node) => {
        return {
          title: node.textContent.trim(),
          width: Math.round(node.getBoundingClientRect().width * 10) / 10,
        }
      }),
    }
  })()`)
}

function assertSameMenuLayout(params) {
  const { baseline, next, label, phase } = params

  if (next === null) {
    throw new Error(`${label}: the menu is missing at ${phase}`)
  }

  if (Math.abs(next.width - baseline.width) > WIDTH_TOLERANCE_PX) {
    throw new Error(
      `${label}: ${phase} width ${String(next.width)} differs from ${String(baseline.width)}`,
    )
  }

  if (next.titles.length !== baseline.titles.length) {
    throw new Error(
      `${label}: ${phase} row count ${String(next.titles.length)} differs from ${String(baseline.titles.length)}`,
    )
  }

  for (const [index, before] of baseline.titles.entries()) {
    const after = next.titles[index]

    if (after.title !== before.title) {
      throw new Error(
        `${label}: ${phase} row ${String(index)} changed from ${before.title} to ${after.title}`,
      )
    }

    if (Math.abs(after.width - before.width) > WIDTH_TOLERANCE_PX) {
      throw new Error(
        `${label}: ${phase} row ${before.title} title width ${String(after.width)} differs from ${String(before.width)}`,
      )
    }
  }
}

async function closeMenu(driver) {
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-model-menu]')`,
    WAIT_MS,
    'the model menu to close',
  )
}

/**
 * Width and title boxes stay fixed across repeated reopens and a selection.
 */
async function assertReopenStable(params) {
  const { driver, chip, baseline, label } = params

  for (let cycle = 1; cycle <= 3; cycle += 1) {
    await closeMenu(driver)
    await openMenu(driver, chip)
    await sleep(TYPE_DELAY_MS)
    const next = await menuLayout(driver)

    assertSameMenuLayout({ baseline, next, label, phase: `reopen ${String(cycle)}` })
  }

  const picked = await driver.evaluate(`(() => {
    const row = [...document.querySelectorAll('[data-model-menu] [data-demo-model]')].find((node) => {
      return !node.disabled && node.getAttribute('aria-pressed') !== 'true' && node.querySelector('[data-model-title]') !== null
    })
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!picked) {
    throw new Error(`${label}: no enabled unselected model row to pick`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[data-model-menu]')`,
    WAIT_MS,
    'the model menu to close after selection',
  )
  await openMenu(driver, chip)
  await sleep(TYPE_DELAY_MS)
  const afterPick = await menuLayout(driver)

  assertSameMenuLayout({ baseline, next: afterPick, label, phase: 'after selection' })
  console.log(`# model menu stable ${label} ${JSON.stringify({ width: baseline.width })}`)
}

async function captureDpr2(params) {
  const { driver, width, height, name } = params

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(name)}`)
  await driver.setViewport(width, height)
  await driver.waitFor('window.devicePixelRatio === 1', 10_000, 'the DPR 1 restore')
}

/**
 * Every row puts its icon tile first, so all titles share one left edge.
 * The endpoint badge sits in the tile and never overlaps a capability chip.
 */
async function assertRowAlignment(driver, label) {
  const rows = await driver.evaluate(`(() => {
    const rect = (node) => {
      if (node === null) return null
      const box = node.getBoundingClientRect()
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom }
    }

    return [...document.querySelectorAll('[data-model-menu] [data-model-title]')].map((title) => {
      const row = title.closest('button')
      return {
        title: title.textContent.trim(),
        titleLeft: rect(title).left,
        hasIcon: row !== null && row.querySelector('[data-model-icon]') !== null,
        badge: row === null ? null : rect(row.querySelector('[data-endpoint-badge]')),
        chips: row === null
          ? []
          : [...row.querySelectorAll('[data-model-badge]')].map(rect),
      }
    })
  })()`)

  if (rows.length === 0) {
    throw new Error(`${label}: the menu showed no model rows`)
  }

  if (rows.some((row) => !row.hasIcon)) {
    throw new Error(`${label}: a model row has no icon tile ${JSON.stringify(rows)}`)
  }

  const custom = rows.filter((row) => row.badge !== null)

  if (custom.length === 0) {
    throw new Error(`${label}: the menu showed no ComfyUI row with an endpoint badge`)
  }

  const lefts = rows.map((row) => row.titleLeft)
  const spread = Math.max(...lefts) - Math.min(...lefts)

  if (spread > 1) {
    throw new Error(`${label}: title left edges spread ${spread}px ${JSON.stringify(lefts)}`)
  }

  const overlaps = custom.filter((row) => {
    return row.chips.some((chip) => {
      return !(
        row.badge.right <= chip.left ||
        chip.right <= row.badge.left ||
        row.badge.bottom <= chip.top ||
        chip.bottom <= row.badge.top
      )
    })
  })

  if (overlaps.length > 0) {
    throw new Error(`${label}: the endpoint badge overlaps a chip ${JSON.stringify(overlaps)}`)
  }

  console.log(
    `# model row alignment ${label} ${JSON.stringify({ spread, customRows: custom.length })}`,
  )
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

  const checkWidths = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-model-menu] [data-model-title]')].map((title) => {
      const row = title.closest('button')
      const slot = row === null ? null : row.querySelector('[data-model-check]')
      return slot === null ? null : Math.round(slot.getBoundingClientRect().width * 10) / 10
    })
  })()`)

  if (checkWidths.some((width) => width === null)) {
    throw new Error(`${label}: a model row has no check slot`)
  }

  if (new Set(checkWidths).size > 1) {
    throw new Error(`${label}: the model check slots differ ${JSON.stringify(checkWidths)}`)
  }
}

/**
 * Every row shows one short final price, never a from word or a struck list.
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

  const isShortPrice = (text) => {
    // A local row without a price keeps its slot empty, OpenRouter says unknown.
    if (text === '' || text === 'Price unknown') {
      return true
    }

    return !text.includes('from') && text.endsWith('+') && (text.match(/≈/gu) ?? []).length <= 1
  }

  const broken = rows.filter((row) => {
    return (
      row.prices.length !== 1 ||
      row.struck.length > 0 ||
      row.chips.length > 0 ||
      !row.prices.every(isShortPrice)
    )
  })

  if (broken.length > 0) {
    throw new Error(`${label}: rows without one short final price ${JSON.stringify(broken)}`)
  }

  console.log(`# model rows ${label} ${JSON.stringify(rows.map((row) => row.prices))}`)
}

/**
 * The struck list and the final price show only on Generate, never in rows or
 * on the Model card.
 */
async function assertGeneratePrices(driver, label) {
  const read = await driver.evaluate(`(() => {
    const action = document.querySelector('[data-landmark="generate-action"]')
    if (action === null) return null
    return {
      text: action.innerText.trim(),
      list: [...action.querySelectorAll('[data-price-list]')].map((node) => node.textContent.trim()),
      final: [...action.querySelectorAll('[data-price-final]')].map((node) => node.textContent.trim()),
    }
  })()`)

  if (read === null) {
    throw new Error(`${label}: the Generate action is missing`)
  }

  if (read.final.length !== 1) {
    throw new Error(`${label}: Generate needs one final price ${JSON.stringify(read)}`)
  }

  if (read.list.length > 1) {
    throw new Error(`${label}: Generate kept several struck prices ${JSON.stringify(read)}`)
  }

  if (read.list.length === 1 && read.list[0] === read.final[0]) {
    throw new Error(`${label}: Generate struck the final price ${JSON.stringify(read)}`)
  }

  if ((read.text.match(/≈/gu) ?? []).length > 1) {
    throw new Error(`${label}: Generate kept more than one estimate mark ${JSON.stringify(read)}`)
  }

  console.log(`# generate prices ${label} ${JSON.stringify(read)}`)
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
  const { driver, chip, label, kind, query, width, height, shotName } = params
  const open = await menuWidth(driver)

  if (open === null) {
    throw new Error(`${label}: the menu is not open`)
  }

  await sleep(SETTLE_MS)

  const settled = await menuWidth(driver)

  await assertTitlesFit(driver, `${label} after prices`)
  await assertRowAlignment(driver, label)
  await assertRowPrices(driver, label)

  const card = await readModelCard(driver, kind)

  if (card === null) {
    throw new Error(`${label}: the model card is missing`)
  }

  if (card.hasList) {
    throw new Error(`${label}: the model card kept a struck list ${JSON.stringify(card)}`)
  }

  console.log(`# model card ${label} ${JSON.stringify(card)}`)

  await captureDpr2({ driver, width, height, name: shotName })

  const baseline = await menuLayout(driver)

  await assertReopenStable({ driver, chip, baseline, label })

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

  await closeMenu(driver)
  await assertGeneratePrices(driver, label)
}

// The image tab uses the bar variant, the video tab the panel variant.
const MENUS = [
  {
    name: 'models/image-menu-fits',
    tab: 'Image',
    chip: IMAGE_CHIP,
    kind: 'image',
    variant: 'bar',
    query: 'seedream',
  },
  {
    name: 'models/video-menu-fits',
    tab: 'Video',
    chip: VIDEO_CHIP,
    kind: 'video',
    variant: 'panel',
    query: 'seedance',
  },
]

async function menuFits(context, menu) {
  const { driver, width, height } = context
  const label = `${String(menu.variant)} model menu`

  await openApp(context)
  await gotoTab(driver, menu.tab)
  await openMenu(driver, menu.chip)
  await driver.waitFor(
    `window.__e2e.exists('[data-model-menu] [data-endpoint-badge]')`,
    WAIT_MS,
    'a ComfyUI model row',
  )
  await assertTitlesFit(driver, label)
  await assertStableWidth({
    driver,
    chip: menu.chip,
    label,
    kind: menu.kind,
    query: menu.query,
    width,
    height,
    shotName: `models-${String(menu.variant)}-menu-fits-${String(width)}`,
  })
}

export const cases = MENUS.map((menu) => {
  return {
    name: menu.name,
    run: (context) => {
      return menuFits(context, menu)
    },
    needsSeed: false,
    fresh: true,
  }
})
