import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(itemId) {
  return `#history-item-${itemId}`
}

function savedOutputId(record) {
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  return output.id
}

async function openStage(context, tab, itemId) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, tab)
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(itemId))})`,
    WAIT_MS,
    'the record tile',
  )
  await driver.click(`${tileOf(itemId)} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="Tools"]')`,
    WAIT_MS,
    'the viewer Tools pill after open',
  )
}

async function startUpscale(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="Tools"]')`,
    WAIT_MS,
    'the viewer Tools pill before the menu',
  )
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === 'Upscale'
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Tools menu has no Upscale item')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel',
  )
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[data-upscale-run]')
      return button !== null && button.disabled === false
    })()`,
    WAIT_MS,
    'the upscale run button',
  )
  await driver.click('[data-upscale-run]')
}

function viewerExists(selector) {
  return `window.__e2e.exists(${JSON.stringify(`[role="dialog"] ${selector}`)})`
}

/**
 * The card behind the viewer must hide the old media and drop the small badge.
 */
async function assertCardRunOverlay(context, itemId, kind) {
  const { driver } = context
  const card = tileOf(itemId)
  const views = kind === 'video' ? ['List', 'Grid', 'Masonry'] : ['Grid', 'Masonry']

  for (const view of views) {
    await setView(driver, view)
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${card} [data-pending-effect]`)})`,
      WAIT_MS,
      `the ${view} card pending effect`,
    )

    const reading = await driver.evaluate(`(() => {
      const card = document.querySelector(${JSON.stringify(card)})
      if (card === null) return null
      const pending = card.querySelector('[data-pending-effect]')
      const overlay = pending === null ? null : pending.parentElement
      const frame = overlay === null ? null : overlay.parentElement
      const media = frame === null ? null : frame.querySelector('img, video')
      if (overlay === null || frame === null || media === null) return null
      const overlayRect = overlay.getBoundingClientRect()
      const mediaRect = media.getBoundingClientRect()
      const bg = getComputedStyle(overlay).backgroundColor
      const alpha = bg.startsWith('rgba') ? Number(bg.slice(bg.lastIndexOf(',') + 1, -1)) : 1
      const badges = [...card.querySelectorAll('[data-run-badge]')].map((node) => {
        return node.getBoundingClientRect()
      })
      const overlaps = badges.some((badge) => {
        return badge.left < overlayRect.right && badge.right > overlayRect.left &&
          badge.top < overlayRect.bottom && badge.bottom > overlayRect.top
      })
      return {
        alpha,
        covers:
          overlayRect.left <= mediaRect.left + 1 && overlayRect.top <= mediaRect.top + 1 &&
          overlayRect.right >= mediaRect.right - 1 &&
          overlayRect.bottom >= mediaRect.bottom - 1,
        badgeCount: badges.length,
        overlaps,
      }
    })()`)

    if (reading === null) {
      throw new Error(`The ${view} card has no run overlay`)
    }

    if (reading.alpha !== 1) {
      throw new Error(`The ${view} run overlay is not opaque: ${String(reading.alpha)}`)
    }

    if (!reading.covers) {
      throw new Error(`The ${view} run overlay misses the media pixels`)
    }

    if (reading.badgeCount !== 0 || reading.overlaps) {
      throw new Error(
        `The ${view} card keeps a run badge over the overlay: ${JSON.stringify(reading)}`,
      )
    }
  }

  await setView(driver, 'Grid')
}

async function closeUpscalePanel(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(
    `!window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel to close',
  )
}

async function readAttribute(driver, selector, attribute) {
  return driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(`[role="dialog"] ${selector}`)})
    return row === null ? null : row.getAttribute(${JSON.stringify(attribute)})
  })()`)
}

async function runSelectCase(context, kind) {
  const { driver, server } = context
  const record =
    kind === 'video'
      ? await seedVideo(server, `e2e run select ${String(Date.now())}`, {
          duration: 5,
          resolution: '480p',
        })
      : await seedImage(server, `e2e run select ${String(Date.now())}`)
  const tab = kind === 'video' ? 'Video' : 'Image'
  const itemId = kind === 'video' ? record.id : savedOutputId(record)

  await openStage(context, tab, itemId)

  // A first run leaves an edit stack, so the strip lists V1 next to the next run.
  await startUpscale(driver)
  await driver.waitFor(viewerExists('[data-edit-run]'), WAIT_MS, 'the first run row')
  await closeUpscalePanel(driver)
  await driver.waitFor(`!${viewerExists('[data-edit-run]')}`, WAIT_MS, 'the first run to finish')

  await startUpscale(driver)
  await driver.waitFor(viewerExists('[data-edit-run]'), WAIT_MS, 'the pending run row')
  await driver.waitFor(
    viewerExists('[data-edit-run][data-edit-run-current="true"]'),
    WAIT_MS,
    'the run row selected as soon as the run starts',
  )
  await driver.waitFor(viewerExists('[data-pending-effect]'), WAIT_MS, 'the run ring on start')

  const rootVersion = await readAttribute(driver, '[data-edit-version]', 'data-edit-version')

  if (rootVersion === null) {
    throw new Error('The viewer has no root version')
  }

  await closeUpscalePanel(driver)
  await driver.mouseClick(
    `[role="dialog"] [data-edit-version="${rootVersion}"] [data-version-open]`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-version-stage="${rootVersion}"]')`,
    WAIT_MS,
    'the root version stage',
  )

  if (await driver.evaluate(viewerExists('[data-pending-effect]'))) {
    throw new Error('The selected version still shows the run ring')
  }

  await driver.waitFor(
    viewerExists('[data-run-badge]'),
    WAIT_MS,
    'the run badge on another version',
  )

  const runId = await readAttribute(driver, '[data-edit-run]', 'data-edit-run')

  if (runId === null) {
    throw new Error('The viewer has no run row')
  }

  await driver.mouseClick(`[role="dialog"] [data-edit-run="${runId}"] [data-run-open]`)
  await driver.waitFor(
    viewerExists('[data-edit-run][data-edit-run-current="true"]'),
    WAIT_MS,
    'the selected run row',
  )
  await driver.waitFor(viewerExists('[data-pending-effect]'), WAIT_MS, 'the run ring on the media')

  if (await driver.evaluate(viewerExists('[data-run-badge]'))) {
    throw new Error('The selected run still shows the small run badge')
  }

  await assertCardRunOverlay(context, itemId, kind)

  console.log(`# screenshot ${await driver.captureScreenshot(`run-select-${kind}-running`)}`)

  await driver.waitFor(`!${viewerExists('[data-edit-run]')}`, WAIT_MS, 'the finished run row')

  let currentLabel

  try {
    currentLabel = await driver.waitFor(
      `(() => {
        const row = document.querySelector('[role="dialog"] [data-edit-version][data-edit-current="true"]')
        return row === null ? null : row.innerText
      })()`,
      WAIT_MS,
      'the new version selected',
    )
  } catch (error) {
    throw new Error('The new version row was not found', { cause: error })
  }

  if (!currentLabel.includes('Upscale')) {
    throw new Error(`The selected version is ${currentLabel}`)
  }
}

function imageCase(context) {
  return runSelectCase(context, 'image')
}

function videoCase(context) {
  return runSelectCase(context, 'video')
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/details/**',
  'src/features/history/list/HistoryModalMedia.tsx',
  'src/features/shared/history-version-store.ts',
]

export const runSelectCases = [
  {
    name: 'run-select/image',
    run: imageCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '5000', UPSCALE_MOCK: '1' },
  },
  {
    name: 'run-select/video',
    run: videoCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '5000', UPSCALE_MOCK: '1' },
  },
]
