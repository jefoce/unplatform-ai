import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const ZOOMS = [0, 3, 5]
const VIDEO_RECORDS = 24
const IMAGE_RECORDS = 6
const TABS = [
  { tab: 'Video', views: ['List', 'Grid', 'Masonry'] },
  { tab: 'Image', views: ['Grid', 'Masonry'] },
]
const VISIBLE_MAIN = 'main[data-landmark="studio-main"]:not([hidden])'
const TOLERANCE = 1

// Holds the first feed page until the case calls window.__skeletonRelease.
const DELAY_FEED_SCRIPT = `(() => {
  const original = window.fetch
  if (typeof original !== 'function') return
  let release = () => {}
  const gate = new Promise((resolve) => {
    release = resolve
  })
  window.__skeletonRelease = release
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
    const method = init && init.method ? init.method : input instanceof Request ? input.method : 'GET'
    const path = new URL(url, location.origin).pathname
    const isFeed = path === '/api/generations' || path === '/api/images'
    if (String(method).toUpperCase() === 'GET' && isFeed) {
      return gate.then(() => original.call(window, input, init))
    }
    return original.call(window, input, init)
  }
})()`

function viewKey(label) {
  return label.toLowerCase()
}

function near(rect, other) {
  return Math.max(
    Math.abs(rect.left - other.left),
    Math.abs(rect.top - other.top),
    Math.abs(rect.width - other.width),
    Math.abs(rect.height - other.height),
  )
}

async function installFeedDelay(driver) {
  const result = await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: DELAY_FEED_SCRIPT,
  })

  return result.identifier
}

async function removeFeedDelay(driver, identifier) {
  if (identifier === undefined) return

  await driver.send('Page.removeScriptToEvaluateOnNewDocument', { identifier })
}

async function releaseFeed(driver) {
  await driver.evaluate('window.__skeletonRelease && window.__skeletonRelease()')
}

async function settleFrame(driver) {
  await driver.evaluate(
    'new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve) }) })',
  )
}

async function setZoom(driver, zoom) {
  const focused = await driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(VISIBLE_MAIN)})
    const node = root === null ? null : root.querySelector('[aria-label="Zoom"]')
    if (node === null) return false
    node.focus()
    return document.activeElement === node
  })()`)

  if (!focused) {
    throw new Error('No visible zoom slider')
  }

  await driver.pressKey('Home')

  for (let index = 0; index < zoom; index += 1) {
    await driver.pressKey('ArrowRight')
  }

  await driver.waitFor(
    `document.activeElement !== null && document.activeElement.getAttribute('aria-valuenow') === '${String(zoom)}'`,
    5_000,
    `zoom ${String(zoom)}`,
  )
}

async function waitSkeleton(driver, view, zoom) {
  const selector = `${VISIBLE_MAIN} [data-feed-view="${view}"][data-skeleton-zoom="${String(zoom)}"] [data-skeleton-item]`

  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(selector)})
      return node !== null && node.getBoundingClientRect().width > 0
    })()`,
    10_000,
    `the ${view} skeleton at zoom ${String(zoom)}`,
  )
}

async function readRect(driver, selector) {
  return driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(VISIBLE_MAIN)})
    if (root === null) return null
    const node = root.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  })()`)
}

async function waitRealCard(driver, view) {
  const selector = `[data-feed-view="${view}"] [id^="history-item-"]`

  await driver.waitFor(
    `(() => {
      const root = document.querySelector(${JSON.stringify(VISIBLE_MAIN)})
      if (root === null) return false
      const node = root.querySelector(${JSON.stringify(selector)})
      return node !== null && node.getBoundingClientRect().width > 0
    })()`,
    30_000,
    `the first ${view} card`,
  )
}

async function readSkeletons(driver, context) {
  const { width } = context
  const readings = new Map()

  for (const { tab, views } of TABS) {
    await gotoTab(driver, tab)

    for (const label of views) {
      const view = viewKey(label)
      await setView(driver, label)

      for (const zoom of ZOOMS) {
        await setZoom(driver, zoom)
        await waitSkeleton(driver, view, zoom)
        await settleFrame(driver)

        const rect = await readRect(driver, '[data-skeleton-item]')

        if (rect === null) {
          throw new Error(`No ${view} skeleton at zoom ${String(zoom)}`)
        }

        readings.set(`${tab}/${view}/${String(zoom)}`, rect)
      }
    }
  }

  console.log(`# skeleton [${String(width)}] measured ${String(readings.size)} skeleton rects`)

  return readings
}

async function compareFeed(driver, context, skeletons) {
  const { width } = context

  for (const { tab, views } of TABS) {
    await gotoTab(driver, tab)

    for (const label of views) {
      const view = viewKey(label)
      await setView(driver, label)

      for (const zoom of ZOOMS) {
        await setZoom(driver, zoom)
        await waitRealCard(driver, view)
        await settleFrame(driver)

        const key = `${tab}/${view}/${String(zoom)}`
        const skeleton = skeletons.get(key)
        const real = await readRect(driver, `[data-feed-view="${view}"] [id^="history-item-"]`)

        if (real === null) {
          throw new Error(`No first ${view} card at zoom ${String(zoom)}`)
        }

        const delta = near(skeleton, real)
        console.log(
          `# skeleton [${String(width)}] ${key} delta=${String(Math.round(delta * 100) / 100)}px`,
        )

        if (delta > TOLERANCE) {
          throw new Error(
            `${key} shifted by ${String(delta)}px: skeleton ${JSON.stringify(
              skeleton,
            )} real ${JSON.stringify(real)}`,
          )
        }
      }
    }
  }
}

async function seedFeed(server, stamp) {
  const videos = Array.from({ length: VIDEO_RECORDS }, (_, index) => {
    return seedVideo(server, `e2e skeleton video ${stamp} ${String(index)}`, {
      resolution: '480p',
    })
  })
  const images = Array.from({ length: IMAGE_RECORDS }, (_, index) => {
    return seedImage(server, `e2e skeleton image ${stamp} ${String(index)}`, {
      count: 4,
      presetId: 'seedream-5-0-lite',
      resolution: '2K',
    })
  })

  await Promise.all([...videos, ...images])
}

async function historySkeleton(context) {
  const { driver, server } = context
  const stamp = String(Date.now())

  await seedFeed(server, stamp)

  const identifier = await installFeedDelay(driver)

  try {
    await openApp(context)
    await driver.waitFor(
      `typeof window.__skeletonRelease === 'function'`,
      15_000,
      'the skeleton gate',
    )

    const skeletons = await readSkeletons(driver, context)

    await releaseFeed(driver)
    await driver.waitFor(
      `!window.__e2e.exists('${VISIBLE_MAIN} [data-skeleton-item]')`,
      30_000,
      'the feed to load',
    )

    await compareFeed(driver, context, skeletons)
  } finally {
    await releaseFeed(driver).catch(() => {})
    await removeFeedDelay(driver, identifier).catch(() => {})
  }
}

export const widths = [1440, 2560]

export const skeletonCases = [
  {
    name: 'history/skeleton-layout',
    run: historySkeleton,
    needsSeed: false,
    fresh: true,
    // The case seeds before the app interacts, so the cancel window is not observed.
    serverEnv: {
      E2E_SUBMIT_GRACE_MS: '0',
      E2E_MOCK_QUEUE_MS: '20',
      E2E_MOCK_GENERATE_MS: '80',
      E2E_POLL_INTERVAL_MS: '50',
      E2E_HISTORY_POLL_MS: '50',
    },
  },
]
