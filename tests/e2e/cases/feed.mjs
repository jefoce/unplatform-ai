import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import {
  clickGenerate,
  gotoTab,
  openApp,
  resetLocal,
  setPrompt,
  setView,
  titleWithCount,
  waitTitle,
} from '../lib/dom.mjs'
import { seedImage, seedVideo, waitRecord } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const INFINITE_RECORDS = 6
const ZOOM_RECORDS = 2
const IMAGES_PER_RECORD = 4
const ROUNDTRIP_RECORDS = 40
const ROUNDTRIP_BATCH = 8
const RETURN_SAMPLE_MS = 100

/** The app caps active image records at 4, so each batch waits before the next. */
const IMAGE_BATCH = 4

const BATCH_IMAGE_EXTRA = {
  count: IMAGES_PER_RECORD,
  presetId: 'seedream-5-0-lite',
  resolution: '2K',
}

function sortNewestFirst(records) {
  return [...records].sort((left, right) => {
    if (left.createdAt !== right.createdAt) {
      return left.createdAt < right.createdAt ? 1 : -1
    }

    return left.id < right.id ? 1 : -1
  })
}

async function seedImageRecords(server, prefix, count) {
  const records = []

  for (let start = 0; start < count; start += IMAGE_BATCH) {
    const size = Math.min(IMAGE_BATCH, count - start)
    const batch = Array.from({ length: size }, (_, offset) => {
      return seedImage(server, `${prefix} ${String(start + offset)}`, BATCH_IMAGE_EXTRA)
    })

    records.push(...(await Promise.all(batch)))
  }

  return records
}

const VISIBLE_TILES = `window.__e2e.all('[id^="history-item-"]').filter((node) => node.getClientRects().length > 0)`

async function firstRowColumns(driver) {
  return driver.evaluate(`(() => {
    const tiles = ${VISIBLE_TILES}
    if (tiles.length === 0) return 0
    const tops = tiles.map((node) => Math.round(node.getBoundingClientRect().top))
    const first = Math.min(...tops)
    return tops.filter((top) => top === first).length
  })()`)
}

async function waitColumns(driver, columns) {
  await driver.waitFor(
    `(() => {
      const tiles = ${VISIBLE_TILES}
      if (tiles.length === 0) return false
      const tops = tiles.map((node) => Math.round(node.getBoundingClientRect().top))
      const first = Math.min(...tops)
      return tops.filter((top) => top === first).length === ${String(columns)}
    })()`,
    10_000,
    `${String(columns)} grid columns`,
  )
}

async function scrollFeedToEnd(driver, itemId) {
  const selector = `#history-item-${itemId}`
  const deadline = Date.now() + 60_000

  while (Date.now() < deadline) {
    await driver.evaluate(`(() => {
      const scroll = [...document.querySelectorAll('div')].find((node) => {
        return getComputedStyle(node).overflowY === 'auto' && node.querySelector('[id^="history-item-"]') !== null
      })
      if (scroll === undefined) return false
      scroll.scrollTop = scroll.scrollHeight
      return true
    })()`)

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })

    if (await driver.evaluate(`window.__e2e.exists(${JSON.stringify(selector)})`)) {
      return
    }
  }

  throw new Error(`The feed never reached ${selector}`)
}

async function infiniteScrollEnd(context) {
  const { driver, server } = context
  const suffix = String(Date.now())
  const records = await seedImageRecords(server, `e2e infinite ${suffix}`, INFINITE_RECORDS)
  const oldest = sortNewestFirst(records).at(-1)

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[id^="history-item-"]').length > 0`,
    30_000,
    'the first page of the image feed',
  )
  await scrollFeedToEnd(driver, oldest.outputs.at(-1).id)
}

async function gridZoomColumns(context) {
  const { driver, server } = context
  const suffix = String(Date.now())

  await seedImageRecords(server, `e2e zoom ${suffix}`, ZOOM_RECORDS)

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[id^="history-item-"]').length >= ${String(ZOOM_RECORDS * IMAGES_PER_RECORD)}`,
    30_000,
    'the zoom grid tiles',
  )
  await waitColumns(driver, 3)

  await driver.focus('main[data-landmark="studio-main"]:not([hidden]) [aria-label="Zoom"]')
  await driver.pressKey('Home')
  await waitColumns(driver, 8)

  if ((await firstRowColumns(driver)) !== 8) {
    throw new Error('The grid did not widen to eight columns')
  }

  await driver.pressKey('End')
  await waitColumns(driver, 3)

  if ((await firstRowColumns(driver)) !== 3) {
    throw new Error('The grid did not return to three columns')
  }
}

async function firstLoad(context) {
  const { driver } = context

  await openApp(context)
  await driver.waitFor(
    `document.body.innerText.includes('No generations yet')`,
    15_000,
    'the empty video feed',
  )
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `document.body.innerText.includes('No images yet')`,
    15_000,
    'the empty image feed',
  )
  await driver.waitFor(`window.__e2e.exists('[data-island]')`, 10_000, 'the island')
}

async function submitImage(context) {
  const { driver } = context
  const prompt = `e2e submit image ${String(Date.now())}`

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  await driver.waitFor(
    `document.title === ${JSON.stringify(titleWithCount(1))}`,
    30_000,
    'the generating count in the title',
  )
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === 'Open image details')`,
    30_000,
    'the new image tile',
  )
  await waitTitle(driver, 'Unplatform AI', 90_000)
  await driver.waitFor(
    `!window.__e2e.exists('[data-status-pill]')`,
    90_000,
    'the image status to finish',
  )
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === 'Open image details')`,
    30_000,
    'the saved image tile',
  )
}

async function watchImageOnVideoTab(context) {
  const { driver } = context
  const prompt = `e2e hidden image ${String(Date.now())}`

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  await driver.waitFor(
    `document.title === ${JSON.stringify(titleWithCount(1))}`,
    30_000,
    'the generating count in the title',
  )

  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => node.innerText.includes(${JSON.stringify(prompt)}))`,
    90_000,
    'the image ready toast on the video tab',
  )
}

/** Captures ids from `/api/generations` create responses on the page. */
async function trackCreatedIds(driver) {
  await driver.evaluate(`(() => {
    window.__e2eCreatedIds = []
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const response = await originalFetch(input, init)
      const url = typeof input === 'string' ? input : input.url
      const method = init?.method ?? 'GET'
      const pathname = new URL(url, location.href).pathname
      if (method === 'POST' && pathname === '/api/generations') {
        try {
          const body = await response.clone().json()
          if (typeof body.id === 'string') window.__e2eCreatedIds.push(body.id)
        } catch {
          // Not a record response.
        }
      }
      return response
    }
    return true
  })()`)
}

async function submitVideoUntilDone(context) {
  const { driver } = context
  const prompt = `e2e submit video ${String(Date.now())}`

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await trackCreatedIds(driver)
  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  await driver.waitFor(`window.__e2eCreatedIds.length > 0`, 30_000, 'the created video record id')
  const id = await driver.evaluate(`window.__e2eCreatedIds[0]`)

  await driver.waitFor(
    `document.title === ${JSON.stringify(titleWithCount(1))}`,
    30_000,
    'the generating count in the title',
  )
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === 'Open video details')`,
    30_000,
    'the new video tile',
  )
  await waitTitle(driver, 'Unplatform AI', 90_000)
  await driver.waitFor(
    `!window.__e2e.exists('[data-status-pill]')`,
    90_000,
    'the video status to finish',
  )
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === 'Open video details')`,
    30_000,
    'the completed video tile',
  )

  return id
}

async function submitVideo(context) {
  await submitVideoUntilDone(context)
}

async function countFocusEvents(driver) {
  return driver.evaluate(`window.__e2eFocusEvents ?? 0`)
}

async function trackFocusEvents(driver) {
  await driver.evaluate(`(() => {
    window.__e2eFocusEvents = 0
    window.addEventListener('focus', () => {
      window.__e2eFocusEvents += 1
    })
    return true
  })()`)
}

async function videoPosterAfterComplete(context) {
  const { driver, server } = context

  await driver.send('Page.bringToFront')
  await trackFocusEvents(driver)

  const id = await submitVideoUntilDone(context)
  const record = await waitRecord(
    server,
    '/api/generations',
    id,
    (entry) => {
      return entry.status === 'completed'
    },
    'completed video',
  )

  const focusBefore = await countFocusEvents(driver)
  const selector = `#history-item-${record.id} img[src*="/api/thumbs/downloads/"]`

  await driver.waitFor(
    `(() => {
      const image = document.querySelector(${JSON.stringify(selector)})
      return image !== null && image.naturalWidth > 0
    })()`,
    10_000,
    'the fresh video poster to load',
  )

  if ((await countFocusEvents(driver)) !== focusBefore) {
    throw new Error('The fresh video poster appeared after a focus event')
  }
}

async function delay(ms) {
  await new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * The app caps concurrent video generations, so a rejected submit retries.
 */
async function seedOneVideo(server, prompt) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      return await seedVideo(server, prompt, { resolution: '480p' })
    } catch (error) {
      if (!String(error.message).includes('videos already generating')) {
        throw error
      }

      await delay(500)
    }
  }

  throw new Error('video seeding kept hitting the concurrency cap')
}

async function seedVideoRecords(server, prefix, count) {
  const records = []

  for (let start = 0; start < count; start += ROUNDTRIP_BATCH) {
    const size = Math.min(ROUNDTRIP_BATCH, count - start)
    const batch = Array.from({ length: size }, (_, offset) => {
      return seedOneVideo(server, `${prefix} ${String(start + offset)}`)
    })

    records.push(...(await Promise.all(batch)))
  }

  return records
}

const TILE_STATS = `(() => {
  const tiles = window.__e2e.all('[id^="history-item-"]')
  const height = window.innerHeight
  let visible = 0
  let black = 0
  for (const tile of tiles) {
    const rect = tile.getBoundingClientRect()
    if (rect.width === 0 || rect.bottom <= 0 || rect.top >= height) continue
    visible += 1
    const image = tile.querySelector('img[src*="/api/thumbs/"]')
    if (image === null || !image.complete || image.naturalWidth === 0) black += 1
  }
  return { visible, black }
})()`

async function videoTabRoundtripPosters(context) {
  const { driver, server, width } = context
  const prefix = `e2e roundtrip ${String(Date.now())}`

  await seedVideoRecords(server, prefix, ROUNDTRIP_RECORDS)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')

  await driver.waitFor(
    `window.__e2e.all('[id^="history-item-"]').length > 0`,
    120_000,
    'the seeded video tiles',
  )
  await driver.waitFor(
    `(() => { const stats = ${TILE_STATS}; return stats.visible > 0 && stats.black === 0 })()`,
    120_000,
    'the first video posters',
  )
  await driver.waitForIdle(20_000)

  const thumbs = []
  const off = driver.on('Network.requestWillBeSent', (params) => {
    const url = params.request?.url ?? ''

    if (url.includes('/api/thumbs/')) {
      thumbs.push(url)
    }
  })

  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `document.querySelector('main[data-landmark="studio-main"]:not([hidden]) [data-image-prompt-bar]') !== null`,
    15_000,
    'the image workspace',
  )

  const beforeReturn = thumbs.length

  await driver.evaluate(`window.__e2e.clickText('Video')`)
  await new Promise((resolve) => {
    setTimeout(resolve, RETURN_SAMPLE_MS)
  })

  const stats = await driver.evaluate(TILE_STATS)
  const returnRequests = thumbs.length - beforeReturn

  off()

  console.log(
    `# roundtrip ${String(width)} visible=${String(stats.visible)} black=${String(stats.black)} thumbs=${String(returnRequests)}`,
  )

  await driver.waitFor(
    `(() => { const stats = ${TILE_STATS}; return stats.visible > 0 && stats.black === 0 })()`,
    15_000,
    'the posters after returning to video',
  )

  const shot = await driver.captureScreenshot(`round9-tab-roundtrip-${String(width)}`)
  const outDir = path.join(process.env.TMPDIR ?? os.tmpdir(), '0.6.0-round9')

  await fs.mkdir(outDir, { recursive: true })
  await fs.copyFile(shot, path.join(outDir, `return-frame-${String(width)}.png`))

  if (stats.black > 0 || returnRequests > 0) {
    throw new Error(
      `Switch back left ${String(stats.black)} black tiles and ${String(returnRequests)} thumb requests`,
    )
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**', 'src/features/workspace/**']

export const feedCases = [
  {
    name: 'feed/first-load',
    run: firstLoad,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/submit-image',
    run: submitImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/watch-image-on-video-tab',
    run: watchImageOnVideoTab,
    needsSeed: false,
    fresh: true,
    // The hidden feed watch misses an image that finishes before the tab switch.
    serverEnv: { E2E_FAST: '0' },
  },
  {
    name: 'feed/submit-video',
    run: submitVideo,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/video-poster-after-complete',
    run: videoPosterAfterComplete,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/infinite-scroll-end',
    run: infiniteScrollEnd,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/grid-zoom-columns',
    run: gridZoomColumns,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'feed/tab-roundtrip-posters',
    run: videoTabRoundtripPosters,
    needsSeed: false,
    fresh: true,
  },
]
