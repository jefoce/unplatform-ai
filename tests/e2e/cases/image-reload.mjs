import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const TILE_COUNT = 40
const SETTLE_MS = 1_200

function tileImages() {
  return `[...document.querySelectorAll('[aria-label="Open image details"] img')]`
}

async function seedTiles(server, stamp) {
  const prompts = Array.from({ length: TILE_COUNT }, (_, index) => {
    return `e2e reload ${stamp} ${String(index)}`
  })
  const queue = [...prompts]
  const worker = async () => {
    const prompt = queue.shift()

    if (prompt === undefined) {
      return
    }

    await seedImage(server, prompt)
    await worker()
  }

  await Promise.all(Array.from({ length: 4 }, worker))
}

async function waitForGrid(driver) {
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open image details"]').length > 0`,
    WAIT_MS,
    'image tiles',
  )
  await driver.waitFor(
    `${tileImages()}.some((img) => img.complete && img.naturalWidth > 0)`,
    WAIT_MS,
    'a loaded tile image',
  )
  await driver.waitForIdle(WAIT_MS)
}

async function watchTiles(driver) {
  return await driver.evaluate(`(() => {
    const loaded = new Set(
      ${tileImages()}
        .filter((img) => img.complete && img.naturalWidth > 0)
        .map((img) => img.getAttribute('src')),
    )
    window.__e2eReload = { loaded, flips: 0 }
    const inspect = (node) => {
      if (!(node instanceof HTMLImageElement)) return
      const src = node.getAttribute('src')
      if (src !== null && window.__e2eReload.loaded.has(src) && node.style.opacity === '0') {
        window.__e2eReload.flips += 1
      }
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') inspect(record.target)
        for (const node of record.addedNodes) {
          if (node instanceof Element) {
            inspect(node)
            node.querySelectorAll('img').forEach(inspect)
          }
        }
      }
    })
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['style'],
    })
    return Array.from(window.__e2eReload.loaded)
  })()`)
}

function resetWatch(driver) {
  return driver.evaluate(`(() => {
    window.__e2eReload.flips = 0
    return true
  })()`)
}

function flipCount(driver) {
  return driver.evaluate(`window.__e2eReload.flips`)
}

async function resizeStillOnThumbs(context) {
  const { driver, server, width, height } = context
  const stamp = String(Date.now())

  await seedTiles(server, stamp)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await waitForGrid(driver)

  const loadedSrcs = await watchTiles(driver)
  const thumbRequests = new Map()
  const cachedRequests = new Set()
  const offStart = driver.on('Network.requestWillBeSent', (event) => {
    if (event.request.url.includes('/api/thumbs')) {
      thumbRequests.set(event.requestId, event.request.url)
    }
  })
  const offCached = driver.on('Network.requestServedFromCache', (event) => {
    cachedRequests.add(event.requestId)
  })
  const newRequests = () => {
    let count = 0
    for (const [requestId, url] of thumbRequests) {
      if (cachedRequests.has(requestId)) {
        continue
      }
      if (loadedSrcs.some((src) => url.endsWith(src))) {
        count += 1
      }
    }
    return count
  }

  try {
    await driver.setViewport(width, height - 160)
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const flipsDown = await flipCount(driver)
    const requestsDown = newRequests()

    thumbRequests.clear()
    cachedRequests.clear()
    await resetWatch(driver)
    await driver.setViewport(width - 200, height - 160)
    await driver.waitForIdle(WAIT_MS)

    thumbRequests.clear()
    cachedRequests.clear()
    await resetWatch(driver)
    await driver.setViewport(width, height)
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const flipsBack = await flipCount(driver)
    const requestsBack = newRequests()

    console.log(
      `# resize shake loaded ${String(loadedSrcs.length)} srcs, down flips ${String(flipsDown)} requests ${String(requestsDown)}, back flips ${String(flipsBack)} requests ${String(requestsBack)}`,
    )

    if (flipsDown > 0 || requestsDown > 0) {
      throw new Error(
        `A height resize re-faded ${String(flipsDown)} cached tiles and made ${String(requestsDown)} thumb requests`,
      )
    }

    if (flipsBack > 0 || requestsBack > 0) {
      throw new Error(
        `Returning to a cached width re-faded ${String(flipsBack)} tiles and made ${String(requestsBack)} thumb requests`,
      )
    }
  } finally {
    offStart()
    offCached()
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**']

export const imageReloadCases = [
  {
    name: 'history/no-image-reload-on-resize',
    run: resizeStillOnThumbs,
  },
]
