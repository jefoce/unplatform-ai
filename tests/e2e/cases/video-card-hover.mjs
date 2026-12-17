import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const INFO_MS = 10_000

const tileOf = (id) => `#history-item-${id} [data-landmark="history-tile"]`

const visibleTiles = `[...document.querySelectorAll('[data-landmark="history-tile"]')].filter((node) => {
  return node.closest('[inert]') === null && node.getClientRects().length > 0
})`

async function leavePointer(driver) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
}

async function videoCardHover(context) {
  const { driver, server, width, height } = context
  const record = await seedVideo(server, `e2e video hover ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })
  const tile = tileOf(record.id)
  const item = `#history-item-${record.id}`
  const videoState = `(() => {
    const video = document.querySelector(${JSON.stringify(`${tile} video`)})
    if (video === null) return null
    return { paused: video.paused, muted: video.muted, loop: video.loop, readyState: video.readyState }
  })()`

  try {
    await openApp(context)
    await driver.setViewport(width, height, 2)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video card')

    const hasPlayButton = await driver.evaluate(
      `document.querySelector(${JSON.stringify(`${tile} [aria-label="Play video"]`)}) !== null`,
    )

    if (hasPlayButton) {
      throw new Error('A play button overlay is drawn on the video card')
    }

    await driver.waitFor(
      `(() => {
        const tiles = ${visibleTiles}
        if (tiles.length === 0) return false
        return tiles.every((node) => {
          const img = node.querySelector('img[src*="/api/thumbs/"]')
          return img !== null && img.complete && img.naturalWidth > 0
        })
      })()`,
      INFO_MS,
      'a loaded poster on every card',
    )

    await driver.hover(tile)
    await driver.waitFor(
      `(() => {
        const state = ${videoState}
        return state !== null && state.muted && state.loop && !state.paused && state.readyState >= 2
      })()`,
      INFO_MS,
      'hover playback',
    )
    console.log(
      `# screenshot ${await driver.captureScreenshot(`r50-feed-video-hover-playing-${String(width)}`)}`,
    )

    await leavePointer(driver)
    await driver.waitFor(
      `(() => {
        const state = ${videoState}
        return state !== null && state.paused
      })()`,
      INFO_MS,
      'hover playback to pause on leave',
    )
    console.log(
      `# screenshot ${await driver.captureScreenshot(`r50-feed-video-hover-poster-${String(width)}`)}`,
    )

    await driver.hover(tile)
    await driver.mouseClick(`${item} [aria-label="Like"]`)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(`${item} [aria-label="Liked"]`)}) !== null`,
      INFO_MS,
      'the liked badge after the action click',
    )

    const viewerAfterAction = await driver.evaluate(
      `document.querySelector('[data-viewer-item=${JSON.stringify(record.id)}]') !== null`,
    )

    if (viewerAfterAction) {
      throw new Error('An action button click opened the viewer')
    }

    await leavePointer(driver)
    await driver.hover(tile)
    await driver.mouseClick(tile)
    await driver.waitFor(
      `window.__e2e.exists('[data-viewer-item=${JSON.stringify(record.id)}]')`,
      INFO_MS,
      'the viewer after a card click',
    )

    await driver.pressKey('Escape')
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**', 'src/features/player/**']

export const videoCardHoverCases = [
  {
    name: 'card/video-hover-play',
    run: videoCardHover,
  },
]
