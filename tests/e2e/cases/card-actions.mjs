import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const VIEW_KEY = STORAGE_KEYS.imageView
const MIN_ROW_HEIGHT = 150
const COMPACT_BUTTON = 24
const COMPACT_CHECKBOX = 16
const COMPACT_BADGE = 20

function near(actual, expected, tolerance = 0.5) {
  return Math.abs(actual - expected) <= tolerance
}

async function setMasonryView(driver, params) {
  const { zoom, filters = {}, minTiles } = params
  const state = { view: 'masonry', zoom, filters }

  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(VIEW_KEY)}, ${JSON.stringify(JSON.stringify({ state, version: 1 }))})`,
  )
  await driver.reload()
  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after view reset',
  )
  await driver.waitFor(
    `window.__e2e.all('[id^="history-item-"]').length >= ${String(minTiles)}`,
    30_000,
    `at least ${String(minTiles)} masonry tiles`,
  )
}

async function measureActions(driver, selector) {
  return driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(selector)})
    if (tile === null) return null
    const tileRect = tile.getBoundingClientRect()
    const buttons = [...tile.querySelectorAll('button[aria-label]')]
      .filter((node) => {
        const rect = node.getBoundingClientRect()
        return rect.width > 0 && rect.left > tileRect.left + tileRect.width / 2
      })
      .map((node) => {
        const rect = node.getBoundingClientRect()
        return {
          label: node.getAttribute('aria-label'),
          width: rect.width,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          opacity: Number(getComputedStyle(node).opacity),
        }
      })
    return {
      tile: {
        left: tileRect.left,
        right: tileRect.right,
        top: tileRect.top,
        bottom: tileRect.bottom,
        width: tileRect.width,
        height: tileRect.height,
      },
      buttons,
    }
  })()`)
}

function visibleAction(buttons) {
  return buttons.find((button) => {
    return button.label !== 'More actions' && button.opacity > 0.9
  })
}

async function actionIconBox(driver, selector) {
  return driver.evaluate(`(() => {
    const icon = document.querySelector(${JSON.stringify(`${selector} svg`)})
    if (icon === null) return null
    const rect = icon.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

function sameIconBox(before, after) {
  const keys = ['x', 'y', 'width', 'height']

  return keys.every((key) => {
    return Math.abs(before[key] - after[key]) < 0.01
  })
}

async function waitForActions(driver, selector) {
  await driver.waitFor(
    `(() => {
      const tile = document.querySelector(${JSON.stringify(selector)})
      if (tile === null) return false
      const tileRect = tile.getBoundingClientRect()
      return [...tile.querySelectorAll('button[aria-label]')].some((node) => {
        const rect = node.getBoundingClientRect()
        return rect.left > tileRect.left + tileRect.width / 2 && Number(getComputedStyle(node).opacity) > 0.9
      })
    })()`,
    10_000,
    'the revealed action buttons',
  )
}

async function compactActions(context) {
  const { driver, server, width, height } = context
  const query = `e2e card actions ${String(width)} ${String(Date.now())}`
  const seeds = Array.from({ length: 4 }, (_, index) => {
    return seedImage(server, `${query} ${String(index)}`, { aspectRatio: '21:9' })
  })

  await Promise.all(seeds)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setMasonryView(driver, { zoom: 0, filters: { q: query }, minTiles: 4 })

  const heights = await driver.evaluate(
    `window.__e2e.all('[id^="history-item-"]').map((node) => node.getBoundingClientRect().height)`,
  )

  for (const tileHeight of heights) {
    if (tileHeight < MIN_ROW_HEIGHT) {
      throw new Error(`Masonry tile height ${String(tileHeight)} < ${String(MIN_ROW_HEIGHT)}`)
    }
  }

  const formattedHeights = heights.map((tileHeight) => {
    return tileHeight.toFixed(2)
  })
  const minHeight = Math.min(...heights)
  const maxHeight = Math.max(...heights)

  console.log(
    `# tiles ${String(heights.length)} heights ${formattedHeights.join(', ')} min ${minHeight.toFixed(2)} max ${maxHeight.toFixed(2)}`,
  )

  await driver.hover('[data-compact="true"]')
  await waitForActions(driver, '[data-compact="true"]')

  const likeSelector = '[data-compact="true"] button[aria-label="Like"]'
  const iconBefore = await actionIconBox(driver, likeSelector)

  if (iconBefore === null) {
    throw new Error('No compact like icon')
  }

  await driver.hover(likeSelector)
  await new Promise((resolve) => {
    setTimeout(resolve, 150)
  })

  const iconAfter = await actionIconBox(driver, likeSelector)

  if (iconAfter === null || !sameIconBox(iconBefore, iconAfter)) {
    throw new Error(
      `Compact icon moved ${JSON.stringify(iconBefore)} -> ${JSON.stringify(iconAfter)}`,
    )
  }

  console.log(
    `# compact icon before ${JSON.stringify(iconBefore)} after ${JSON.stringify(iconAfter)}`,
  )

  const compact = await measureActions(driver, '[data-compact="true"]')

  if (compact === null) {
    throw new Error('No compact tile to measure')
  }

  const actionButton = visibleAction(compact.buttons)

  if (actionButton === undefined) {
    throw new Error('No visible compact action button')
  }

  if (!near(actionButton.width, COMPACT_BUTTON)) {
    throw new Error(
      `Compact action button width ${String(actionButton.width)} != ${String(COMPACT_BUTTON)}`,
    )
  }

  const compactWidths = compact.buttons.map((button) => {
    return button.width
  })
  const compactHeights = compact.buttons.map((button) => {
    return button.bottom - button.top
  })

  for (const buttonWidth of compactWidths) {
    if (!near(buttonWidth, COMPACT_BUTTON)) {
      throw new Error(
        `Compact action column width ${String(buttonWidth)} != ${String(COMPACT_BUTTON)}`,
      )
    }
  }

  for (const buttonHeight of compactHeights) {
    if (!near(buttonHeight, COMPACT_BUTTON)) {
      throw new Error(
        `Compact action column height ${String(buttonHeight)} != ${String(COMPACT_BUTTON)}`,
      )
    }
  }

  console.log(
    `# compact action sizes ${compactWidths
      .map((value) => {
        return value.toFixed(2)
      })
      .join(', ')}`,
  )

  for (const button of compact.buttons) {
    if (
      button.left < compact.tile.left ||
      button.right > compact.tile.right ||
      button.top < compact.tile.top ||
      button.bottom > compact.tile.bottom
    ) {
      throw new Error(`Compact action ${String(button.label)} is outside the tile`)
    }
  }

  const lastBottom = Math.max(
    ...compact.buttons.map((button) => {
      return button.bottom
    }),
  )

  if (lastBottom > compact.tile.bottom - 8) {
    throw new Error(
      `Compact action column bottom ${String(lastBottom)} is not 8px above the tile bottom ${String(compact.tile.bottom)}`,
    )
  }

  console.log(
    `# compact column bottom ${lastBottom.toFixed(2)} tile bottom ${compact.tile.bottom.toFixed(2)}`,
  )

  const checkbox = await driver.evaluate(`(() => {
    const node = document.querySelector('[data-compact="true"] [role="checkbox"]')
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { width: rect.width, height: rect.height }
  })()`)

  if (checkbox === null) {
    throw new Error('No compact selection checkbox to measure')
  }

  if (!near(checkbox.width, COMPACT_CHECKBOX) || !near(checkbox.height, COMPACT_CHECKBOX)) {
    throw new Error(
      `Compact checkbox ${String(checkbox.width)}x${String(checkbox.height)} != ${String(COMPACT_CHECKBOX)}`,
    )
  }

  console.log(`# compact checkbox ${checkbox.width.toFixed(2)}x${checkbox.height.toFixed(2)}`)
  console.log(`# compact ${String(width)}x${String(height)} button ${String(actionButton.width)}`)
  console.log(
    `# screenshot ${await driver.captureScreenshot(`card-actions-compact-${String(width)}`)}`,
  )

  await driver.waitFor(
    `(() => {
      const tile = document.querySelector('[data-compact="true"]')
      if (tile === null) return false
      return [...tile.querySelectorAll('button[aria-label="Like"]')].some((node) => {
        return Number(getComputedStyle(node).opacity) > 0.9
      })
    })()`,
    10_000,
    'the visible favorite action',
  )

  await driver.mouseClick('[data-compact="true"] button[aria-label="Like"]')
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
  await driver.waitFor(
    `document.querySelector('[data-compact="true"] button[aria-label="Liked"]') !== null`,
    10_000,
    'the liked badge on the compact tile',
  )

  const badgeHeight = await driver.evaluate(`(() => {
    const node = document.querySelector('[data-compact="true"] button[aria-label="Liked"]')
    if (node === null) return 0
    return node.getBoundingClientRect().height
  })()`)

  if (!near(badgeHeight, COMPACT_BADGE)) {
    throw new Error(`Compact liked badge height ${String(badgeHeight)} != ${String(COMPACT_BADGE)}`)
  }

  console.log(`# compact liked badge height ${badgeHeight.toFixed(2)}`)

  await context.fixture('layoutSquare')
  await context.fixture('layoutWide')
  await setMasonryView(driver, { zoom: 5, filters: { q: 'e2e layout' }, minTiles: 2 })
  await gotoTab(driver, 'Image')

  const isCompact = await driver.evaluate(
    `document.querySelector('[id^="history-item-"] [data-compact="true"]') !== null`,
  )

  if (isCompact) {
    throw new Error('Default zoom tile is still compact')
  }

  await driver.hover('[id^="history-item-"]')
  await waitForActions(driver, '[id^="history-item-"]')

  const normal = await measureActions(driver, '[id^="history-item-"]')

  if (normal === null) {
    throw new Error('No default tile to measure')
  }

  const normalButton = visibleAction(normal.buttons)

  if (normalButton === undefined) {
    throw new Error('No visible default action button')
  }

  if (!near(normalButton.width, COMPACT_BUTTON)) {
    throw new Error(
      `Default action button width ${String(normalButton.width)} != ${String(COMPACT_BUTTON)}`,
    )
  }

  console.log(`# default button ${String(normalButton.width)}`)
  console.log(`# default tile ${normal.tile.height.toFixed(2)}`)
  console.log(
    `# screenshot ${await driver.captureScreenshot(`card-actions-default-${String(width)}`)}`,
  )
}

async function likeButtonBox(driver, selector) {
  await driver.hover(selector)
  await driver.waitFor(
    `(() => {
      const tile = document.querySelector(${JSON.stringify(selector)})
      if (tile === null) return false
      const button = tile.querySelector('button[aria-label="Like"]')
      return button !== null && Number(getComputedStyle(button).opacity) > 0.9
    })()`,
    10_000,
    'the revealed Like button',
  )

  return driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(selector)})
    if (tile === null) return null
    const button = tile.querySelector('button[aria-label="Like"]')
    if (button === null) return null
    const rect = button.getBoundingClientRect()
    return { width: rect.width, height: rect.height }
  })()`)
}

async function videoRowActionSize(context) {
  const { driver, server, width } = context
  const query = `e2e video row size ${String(width)} ${String(Date.now())}`
  const [video, image] = await Promise.all([
    seedVideo(server, query, { resolution: '480p' }),
    seedImage(server, `${query} image`),
  ])
  const imageOutput = image.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (imageOutput === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'List')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${video.id}`)})`,
      20_000,
      'the video row',
    )
    const videoBox = await likeButtonBox(driver, `#history-item-${video.id}`)

    await gotoTab(driver, 'Image')
    await setMasonryView(driver, { zoom: 5, filters: { q: query }, minTiles: 1 })
    await gotoTab(driver, 'Image')
    const imageBox = await likeButtonBox(driver, `#history-item-${imageOutput.id}`)

    if (videoBox === null || imageBox === null) {
      throw new Error('One card has no Like button')
    }

    if (!near(videoBox.width, imageBox.width) || !near(videoBox.height, imageBox.height)) {
      throw new Error(
        `Video row Like ${String(videoBox.width)}x${String(videoBox.height)} differs from image ${String(imageBox.width)}x${String(imageBox.height)}`,
      )
    }

    console.log(`# video row and image card Like both ${String(videoBox.width)}`)
  } finally {
    await Promise.all([
      server.api(`/api/videos/${video.id}`, { method: 'DELETE' }).catch(() => null),
      server.api(`/api/images/${image.id}`, { method: 'DELETE' }).catch(() => null),
    ])

    // The masonry filter would hide the next case's records.
    await resetLocal(driver, [VIEW_KEY]).catch(() => null)
  }
}

const LAYOUT_VIEWS = ['Grid', 'Masonry', 'List']

const LAYOUT_TILE_OF = {
  Grid: '[data-landmark="history-tile"]',
  Masonry: '[data-landmark="history-tile"]',
  List: '[data-row-media]',
}

function checkActionsInside(params) {
  const { view, measured } = params

  for (const button of measured.buttons) {
    if (
      button.left < measured.tile.left ||
      button.right > measured.tile.right ||
      button.top < measured.tile.top ||
      button.bottom > measured.tile.bottom
    ) {
      throw new Error(`${view} action ${String(button.label)} is outside the card`)
    }
  }
}

/**
 * Button size the card asks for through --card-action-size, or the 24 px default.
 */
async function expectedActionSize(driver, tileSelector) {
  const value = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    if (tile === null) return ''
    return getComputedStyle(tile).getPropertyValue('--card-action-size').trim()
  })()`)
  const parsed = Number.parseFloat(String(value))

  return Number.isFinite(parsed) ? parsed : COMPACT_BUTTON
}

async function layoutActionSizes(context) {
  const { driver, server, width, height } = context
  const query = `e2e card action layout ${String(width)} ${String(Date.now())}`
  const video = await seedVideo(server, query, { duration: 5, resolution: '480p' })
  const visible = []

  try {
    await openApp(context)
    await driver.setViewport(width, height, 2)
    await gotoTab(driver, 'Video')

    for (const view of LAYOUT_VIEWS) {
      await setView(driver, view)
      const wrapper = `#history-item-${video.id}`
      const tileSelector = `${wrapper} ${LAYOUT_TILE_OF[view]}`

      await driver.waitFor(
        `window.__e2e.exists(${JSON.stringify(`${wrapper} ${LAYOUT_TILE_OF[view]}`)})`,
        20_000,
        `the ${view} video card`,
      )
      await driver.hover(wrapper)
      await waitForActions(driver, tileSelector)

      const measured = await measureActions(driver, tileSelector)

      if (measured === null) {
        throw new Error(`No ${view} card to measure`)
      }

      if (measured.buttons.length === 0) {
        throw new Error(`No ${view} action buttons to measure`)
      }

      // The tile hands its width-based size to the buttons. A list row sets none, so 24 px.
      const expected = await expectedActionSize(driver, tileSelector)

      for (const button of measured.buttons) {
        const buttonHeight = button.bottom - button.top

        if (!near(button.width, expected) || !near(buttonHeight, expected)) {
          throw new Error(
            `${view} action ${String(button.label)} is ${String(button.width)}x${String(buttonHeight)} != ${String(expected)}`,
          )
        }
      }

      checkActionsInside({ view, measured })

      visible.push({
        view,
        sizes: measured.buttons.map((button) => {
          return `${button.width}x${button.bottom - button.top}`
        }),
      })

      console.log(
        `# screenshot ${await driver.captureScreenshot(`r50-feed-card-actions-${view.toLowerCase()}-${String(width)}`)}`,
      )
    }

    for (const entry of visible) {
      console.log(`# ${entry.view} action sizes ${entry.sizes.join(', ')}`)
    }
  } finally {
    await server.api(`/api/videos/${video.id}`, { method: 'DELETE' }).catch(() => null)
    await resetLocal(driver, [STORAGE_KEYS.historyView]).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**']

export const cardActionsCases = [
  {
    name: 'card-actions/compact',
    run: compactActions,
  },
  {
    name: 'card-actions/video-row-size',
    run: videoRowActionSize,
  },
  {
    name: 'card-actions/layout-sizes',
    run: layoutActionSizes,
  },
]
