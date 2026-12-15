import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedCoverVersion, seedImage } from '../lib/server.mjs'

const MAX_OPEN_MS = 2000

async function deleteRecord(server, id) {
  await server.api(`/api/images/${id}`, { method: 'DELETE' }).catch(() => null)
}

async function requestColdThumb(server, file) {
  const startedAt = performance.now()
  const response = await fetch(
    `${server.baseUrl}/api/thumbs/images/${encodeURIComponent(file)}?w=1920`,
    { headers: { cookie: `upai_session=${server.token}` } },
  )
  await response.arrayBuffer()

  return { status: response.status, ms: performance.now() - startedAt }
}

async function measureViewerOpen(driver, itemId) {
  return driver.evaluate(`(async () => {
    const tile = document.querySelector('#history-item-${itemId} [aria-label="Open image details"]')
    if (tile === null) return null
    const startedAt = performance.now()
    tile.click()
    const deadline = startedAt + 5000
    while (performance.now() < deadline) {
      const dialog = document.querySelector('[role="dialog"]')
      if (dialog !== null) {
        const image = [...dialog.querySelectorAll('img')].find((node) => {
          return node.getAttribute('aria-hidden') !== 'true'
        })
        if (image !== undefined && image.complete && image.naturalWidth > 0) {
          return Math.round(performance.now() - startedAt)
        }
      }
      await new Promise((resolve) => {
        requestAnimationFrame(resolve)
      })
    }
    return null
  })()`)
}

async function coldViewerOpen(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e cold viewer ${String(Date.now())}`, {
    aspectRatio: '1:1',
    resolution: '4K',
  })
  const output = record.outputs[0]

  if (output === undefined) {
    throw new Error('The seeded image has no output')
  }

  await seedCoverVersion(server, record, output)

  try {
    const cold = await requestColdThumb(server, output.file)

    if (cold.status !== 200) {
      throw new Error(`The cold 1920px thumb answered ${String(cold.status)}`)
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id} [aria-label="Open image details"]')`,
      10_000,
      'the image tile',
    )

    const openMs = await measureViewerOpen(driver, output.id)

    if (openMs === null) {
      throw new Error('The cold viewer never showed a thumbnail')
    }

    console.log(`cold-viewer: ${JSON.stringify({ cold1920Ms: Math.round(cold.ms), openMs })}`)

    if (openMs >= MAX_OPEN_MS) {
      throw new Error(`The cold viewer open took ${String(openMs)}ms`)
    }
  } finally {
    const isOpen = await driver
      .evaluate(`window.__e2e.exists('[role="dialog"]')`)
      .catch(() => false)

    if (isOpen) {
      await driver.pressKey('Escape').catch(() => null)
    }

    await deleteRecord(server, record.id)
  }
}

export const widths = [1440]

export const globs = ['src/app/api/thumbs/**', 'src/server/media/**', 'src/features/history/**']

export const coldViewerCases = [
  {
    name: 'viewer/cold-open',
    run: coldViewerOpen,
    needsSeed: false,
  },
]
