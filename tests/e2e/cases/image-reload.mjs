import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const TILE_COUNT = 40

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
}

function settleTiles(driver) {
  return driver.evaluate(`window.__e2eReload.settle()`, WAIT_MS)
}

async function watchTiles(driver) {
  return await driver.evaluate(`(() => {
    const loaded = new Set(
      ${tileImages()}
        .filter((img) => img.complete && img.naturalWidth > 0)
        .map((img) => img.getAttribute('src')),
    )
    window.__e2eReload = { loaded, flips: 0, changes: 0 }
    const inspect = (node) => {
      if (!(node instanceof HTMLImageElement)) return
      const src = node.getAttribute('src')
      if (src !== null && window.__e2eReload.loaded.has(src) && node.style.opacity === '0') {
        window.__e2eReload.flips += 1
      }
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        window.__e2eReload.changes += 1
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
      attributeFilter: ['src', 'style'],
    })
    const tileImgs = () => ${tileImages()}
    const isLoaded = (imgs) => {
      return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0)
    }
    window.__e2eReload.settle = () => new Promise((resolve, reject) => {
      const deadline = Date.now() + ${String(WAIT_MS)}
      const check = () => {
        if (Date.now() > deadline) {
          reject(new Error('Timed out waiting for the tile images to settle'))
          return
        }
        if (!isLoaded(tileImgs())) {
          requestAnimationFrame(check)
          return
        }
        const changes = window.__e2eReload.changes
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (window.__e2eReload.changes === changes) {
              resolve(true)
              return
            }
            check()
          })
        })
      }
      check()
    })
    window.__e2eReload.nextResize = (targetWidth, targetHeight) => new Promise((resolve, reject) => {
      const isAtTarget = () => {
        return Math.abs(window.innerWidth - targetWidth) <= 1 && Math.abs(window.innerHeight - targetHeight) <= 1
      }
      const settle = () => {
        window.__e2eReload.settle().then(resolve, reject)
      }
      if (isAtTarget()) {
        settle()
        return
      }
      const onResize = () => {
        window.removeEventListener('resize', onResize)
        clearTimeout(timer)
        settle()
      }
      const timer = setTimeout(() => {
        window.removeEventListener('resize', onResize)
        reject(new Error('Timed out waiting for a resize'))
      }, ${String(WAIT_MS)})
      window.addEventListener('resize', onResize)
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
  await settleTiles(driver)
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
    const settledDown = driver.evaluate(
      `window.__e2eReload.nextResize(${String(width)}, ${String(height - 160)})`,
      WAIT_MS,
    )
    await Promise.all([settledDown, driver.setViewport(width, height - 160)])
    const flipsDown = await flipCount(driver)
    const requestsDown = newRequests()

    thumbRequests.clear()
    cachedRequests.clear()
    await resetWatch(driver)
    const settledNarrower = driver.evaluate(
      `window.__e2eReload.nextResize(${String(width - 200)}, ${String(height - 160)})`,
      WAIT_MS,
    )
    await Promise.all([settledNarrower, driver.setViewport(width - 200, height - 160)])

    thumbRequests.clear()
    cachedRequests.clear()
    await resetWatch(driver)
    const settledBack = driver.evaluate(
      `window.__e2eReload.nextResize(${String(width)}, ${String(height)})`,
      WAIT_MS,
    )
    await Promise.all([settledBack, driver.setViewport(width, height)])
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
    needsSeed: false,
    fresh: true,
  },
]
