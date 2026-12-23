import { gotoTab, openApp } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 15_000
const IMAGE_WAIT_MS = 2_000
const IMAGE_BATCH = {
  count: 2,
  presetId: 'seedream-5-0-lite',
  resolution: '2K',
}
const SWITCHES = ['Image', 'Video', 'Image', 'Video']
const VISIBLE_TILES_EXISTS = `window.__e2e.all('[id^="history-item-"]').some((node) => node.getClientRects().length > 0)`
const POSTER_WIDTHS = [320, 640, 960, 1280, 1600, 1920]

async function prewarmVideoPosters(server, records) {
  for (const record of records) {
    const file = record.output?.preview ?? record.output?.video

    if (typeof file !== 'string' || file === '') {
      continue
    }

    for (const width of POSTER_WIDTHS) {
      const query = new URLSearchParams({ w: String(width), v: record.updatedAt })
      const url = `${server.baseUrl}/api/thumbs/videos/${encodeURIComponent(file)}?${query.toString()}`
      const response = await fetch(url, { headers: { cookie: `upai_session=${server.token}` } })

      if (!response.ok) {
        throw new Error(`Video poster prewarm answered ${String(response.status)} for ${url}`)
      }

      await response.arrayBuffer()
    }
  }
}

const VISIBLE_TILES = `window.__e2e.all('[id^="history-item-"]').filter((node) => {
  const rect = node.getBoundingClientRect()
  return node.getClientRects().length > 0 && rect.width > 0 && rect.height > 0 && rect.top < window.innerHeight && rect.bottom > 0
})`

function tileStats() {
  return `(() => {
    const tiles = ${VISIBLE_TILES}
    const images = tiles.map((tile) => tile.querySelector('img'))
    return {
      visible: tiles.length,
      missing: images.filter((image) => image === null).length,
      incomplete: images.filter((image) => image !== null && !image.complete).length,
      zero: images.filter((image) => image !== null && image.naturalWidth === 0).length,
      width: document.querySelector('[data-feed-view="masonry"]')?.getAttribute('data-grid-width') ?? null,
    }
  })()`
}

function isReady() {
  return `(() => {
    const stats = ${tileStats()}
    return stats.visible > 0 && stats.missing === 0 && stats.incomplete === 0 && stats.zero === 0
  })()`
}

function hasPaintedPixels() {
  return `(() => {
    const tiles = ${VISIBLE_TILES}
    for (const tile of tiles) {
      const image = tile.querySelector('img')
      if (image === null || !image.complete || image.naturalWidth === 0) continue
      const canvas = document.createElement('canvas')
      canvas.width = Math.min(16, image.naturalWidth)
      canvas.height = Math.min(16, image.naturalHeight)
      const context = canvas.getContext('2d')
      if (context === null) continue
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let painted = 0
      for (let index = 0; index < data.length; index += 4) {
        if (data[index] > 8 || data[index + 1] > 8 || data[index + 2] > 8) painted += 1
      }
      if (painted > 0) return true
    }
    return false
  })()`
}

async function checkFeed(driver, label, index) {
  await driver.waitFor(VISIBLE_TILES_EXISTS, WAIT_MS, `the ${label} tiles`)

  try {
    await driver.waitFor(isReady(), IMAGE_WAIT_MS, `the visible ${label} thumbnails`)
    await driver.waitFor(hasPaintedPixels(), IMAGE_WAIT_MS, `painted ${label} pixels`)
  } catch (error) {
    console.log(
      `# switch ${String(index)} ${label} ${JSON.stringify(await driver.evaluate(tileStats()))}`,
    )
    console.log(
      `# screenshot ${await driver.captureScreenshot(`history-tab-switch-fail-${String(index)}`)}`,
    )

    throw error
  }

  console.log(
    `# switch ${String(index)} ${label} ${JSON.stringify(await driver.evaluate(tileStats()))}`,
  )
}

async function switchCase(context, view) {
  const { driver, server } = context
  const prefix = `e2e history tab switch ${String(Date.now())}`

  for (let start = 0; start < 8; start += 4) {
    await Promise.all(
      Array.from({ length: 4 }, (_, offset) => {
        return seedImage(server, `${prefix} image ${String(start + offset)}`, IMAGE_BATCH)
      }),
    )
  }

  const videos = await Promise.all(
    Array.from({ length: 3 }, (_, index) => {
      return seedVideo(server, `${prefix} video ${String(index)}`)
    }),
  )

  await prewarmVideoPosters(server, videos)
  await openApp(context)

  if (view === 'grid') {
    await driver.evaluate(
      `localStorage.setItem('unplatform-ai:image-view', JSON.stringify({ state: { view: 'grid' }, version: 1 }))`,
    )
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the app shell',
    )
  }

  await gotoTab(driver, 'Video')
  await driver.waitForIdle(20_000)
  await checkFeed(driver, 'Video', 0)

  for (const [index, label] of SWITCHES.entries()) {
    await gotoTab(driver, label)
    await checkFeed(driver, label, index + 1)
  }
}

async function posterRevealCase(context) {
  const { driver, server } = context
  const prefix = `e2e history poster ${String(Date.now())}`

  const videos = await Promise.all(
    Array.from({ length: 8 }, (_, index) => {
      return seedVideo(server, `${prefix} ${String(index)}`)
    }),
  )

  await prewarmVideoPosters(server, videos)
  await openApp(context)
  await driver.evaluate(
    `localStorage.setItem('unplatform-ai:view', JSON.stringify({ state: { view: 'grid', zoom: 3 }, version: 1 }))`,
  )
  // The image tab mounts the video grid hidden, the report's first switch.
  await driver.navigate(`${server.baseUrl}/?tab=image`)
  await driver.waitFor(`window.__e2e.exists('[data-island]')`, WAIT_MS, 'the app shell')
  await driver.waitForIdle(15_000)

  await gotoTab(driver, 'Video')
  await checkFeed(driver, 'Video', 1)

  await gotoTab(driver, 'Image')
  await gotoTab(driver, 'Video')
  await checkFeed(driver, 'Video', 3)
}

function masonrySwitch(context) {
  return switchCase(context, 'masonry')
}

function gridSwitch(context) {
  return switchCase(context, 'grid')
}

export const widths = [1440]

export const globs = [
  'src/features/history/list/**',
  'src/features/workspace/**',
  'src/features/studio/Studio.tsx',
  'src/ui/RetryImage.tsx',
  'src/ui/use-image-source.ts',
  'src/lib/use-media-width.ts',
  'src/lib/use-masonry-window.ts',
]

export const historyTabSwitchCases = [
  {
    name: 'history/image-tab-switch',
    run: masonrySwitch,
    needsSeed: false,
  },
  {
    name: 'history/image-tab-switch-grid',
    run: gridSwitch,
    needsSeed: false,
  },
  {
    name: 'history/video-poster-reveal',
    run: posterRevealCase,
    needsSeed: false,
  },
]
