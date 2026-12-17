import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const COLOR_TOLERANCE = 8
const EDGE_INSET_PX = 20

function tileOf(itemId) {
  return `#history-item-${itemId}`
}

function parseHex(hex) {
  const value = hex.replace('#', '')

  return [0, 2, 4].map((offset) => {
    return Number.parseInt(value.slice(offset, offset + 2), 16)
  })
}

function matchesTolerance(pixel, target) {
  return pixel.every((channel, index) => {
    return Math.abs(channel - target[index]) <= COLOR_TOLERANCE
  })
}

async function surfaceColor(driver) {
  const hex = await driver.evaluate(`(() => {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim()
  })()`)

  return parseHex(hex)
}

async function overlayRect(driver, selector) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const pending = node.querySelector('[data-pending-effect]')
    const overlay = pending === null ? null : pending.parentElement
    if (overlay === null) return null
    const rect = overlay.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

async function readClip(driver, clip) {
  const shot = await driver.send('Page.captureScreenshot', { format: 'png', clip })
  const { data, info } = await sharp(Buffer.from(shot.data, 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true })
  const pixels = []

  for (let offset = 0; offset < data.length; offset += info.channels) {
    pixels.push([data[offset], data[offset + 1], data[offset + 2]])
  }

  return pixels
}

async function assertEdge(driver, label, rect, target) {
  const clip = {
    x: Math.round(rect.x + EDGE_INSET_PX),
    y: Math.round(rect.y + rect.height - 3),
    width: Math.max(4, Math.round(rect.width - EDGE_INSET_PX * 2)),
    height: 2,
    scale: 1,
  }
  const pixels = await readClip(driver, clip)
  const wrong = pixels.find((pixel) => {
    return !matchesTolerance(pixel, target)
  })

  if (wrong !== undefined) {
    throw new Error(
      `${label} shows the old media at the bottom edge: ${JSON.stringify(wrong)} not ${JSON.stringify(target)}`,
    )
  }

  const sideClip = {
    x: Math.round(rect.x + rect.width - 3),
    y: Math.round(rect.y + rect.height / 2),
    width: 2,
    height: Math.max(4, Math.round(rect.height / 2 - EDGE_INSET_PX * 2)),
    scale: 1,
  }
  const sidePixels = await readClip(driver, sideClip)
  const sideWrong = sidePixels.find((pixel) => {
    return !matchesTolerance(pixel, target)
  })

  if (sideWrong !== undefined) {
    throw new Error(
      `${label} shows the old media at the right edge: ${JSON.stringify(sideWrong)} not ${JSON.stringify(target)}`,
    )
  }
}

async function assertOverlayEdges(driver, label, selector) {
  const target = await surfaceColor(driver)
  const rect = await overlayRect(driver, selector)

  if (rect === null) {
    throw new Error(`${label} has no run overlay`)
  }

  await assertEdge(driver, label, rect, target)
}

async function startUpscale(driver) {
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
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel to close',
  )
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-edit-run][data-edit-run-current="true"]')`,
    WAIT_MS,
    'the selected run row',
  )
}

// The viewer covers the feed, so hide its layer to read the tile underneath.
async function setViewerLayerHidden(driver, isHidden) {
  await driver.evaluate(`(() => {
    const value = ${JSON.stringify(isHidden ? 'none' : '')}
    for (const target of [document.querySelector('[role="dialog"]'), document.querySelector('.bg-scrim')]) {
      if (target !== null) target.style.display = value
    }
    return true
  })()`)
}

async function overlayEdgeCase(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, `e2e overlay edges ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the video tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

  await startUpscale(driver)

  await assertOverlayEdges(driver, `viewer ${String(width)}`, '[role="dialog"]')

  await setViewerLayerHidden(driver, true)

  for (const view of ['List', 'Grid', 'Masonry']) {
    await setView(driver, view)
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${tileOf(record.id)} [data-pending-effect]`)})`,
      WAIT_MS,
      `the ${view} run overlay`,
    )
    await assertOverlayEdges(driver, `${view} ${String(width)}`, tileOf(record.id))
  }

  await setViewerLayerHidden(driver, false)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the restored run overlay',
  )

  await driver.setViewport(1441, 901, 2)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the fractional run overlay',
  )
  await assertOverlayEdges(driver, 'viewer fractional dpr2', '[role="dialog"]')
  console.log(`# screenshot ${await driver.captureScreenshot('overlay-edges-fractional-dpr2')}`)

  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"] [data-edit-run]')`,
    WAIT_MS,
    'the finished run',
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/list/HistoryModalMedia.tsx',
  'src/features/history/list/HistoryRowMedia.tsx',
  'src/features/history/list/HistoryTile.tsx',
  'src/features/history/list/ToolRunOverlay.tsx',
  'src/features/history/status/StatusOverlay.tsx',
]

export const overlayEdgeCases = [
  {
    name: 'overlay/edges',
    run: overlayEdgeCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '12000', UPSCALE_MOCK: '1' },
  },
]
