import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const COLOR_TOLERANCE = 8
const DPR = 2
const CORNER_SCAN_PX = 10
const EDGE_INSET_PX = 14
const EDGE_STRIP_PX = 2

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

// The progress bar, the run ring and the green backdrop through a corner gap are all green.
function isStageGreen(pixel) {
  const [red, green, blue] = pixel

  return green >= 60 && green - red >= 25 && green - blue >= 25
}

async function surfaceColor(driver) {
  const hex = await driver.evaluate(`(() => {
    return getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim()
  })()`)

  return parseHex(hex)
}

async function screenshotPixels(driver) {
  const file = await driver.captureScreenshot('video-run-overlay')
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const viewportWidth = await driver.evaluate('window.innerWidth')

  if (info.width !== viewportWidth * DPR) {
    throw new Error(
      `The screenshot is ${String(info.width)}px wide, expected ${String(viewportWidth * DPR)}`,
    )
  }

  const scale = info.width / viewportWidth

  function regionPixels(region) {
    const left = Math.round(region.x * scale)
    const top = Math.round(region.y * scale)
    const width = Math.max(1, Math.round(region.width * scale))
    const height = Math.max(1, Math.round(region.height * scale))
    const pixels = []

    for (let y = top; y < top + height; y += 1) {
      for (let x = left; x < left + width; x += 1) {
        const offset = (y * info.width + x) * info.channels
        pixels.push([data[offset], data[offset + 1], data[offset + 2]])
      }
    }

    return pixels
  }

  return regionPixels
}

async function stageRect(driver) {
  return driver.evaluate(`(() => {
    const stage = document.querySelector('[role="dialog"] [data-media-stage]')
    if (stage === null) return null
    const rect = stage.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

function assertCorners(regionPixels, rect) {
  const corners = [
    ['top-left', rect.x, rect.y],
    ['top-right', rect.x + rect.width - CORNER_SCAN_PX, rect.y],
    ['bottom-left', rect.x, rect.y + rect.height - CORNER_SCAN_PX],
    ['bottom-right', rect.x + rect.width - CORNER_SCAN_PX, rect.y + rect.height - CORNER_SCAN_PX],
  ]

  for (const [label, x, y] of corners) {
    const pixels = regionPixels({
      x,
      y,
      width: CORNER_SCAN_PX,
      height: CORNER_SCAN_PX,
    })
    const green = pixels.find(isStageGreen)

    if (green !== undefined) {
      throw new Error(
        `the run overlay shows accent green at the ${label} corner: ${JSON.stringify(green)}`,
      )
    }
  }
}

function assertEdges(regionPixels, rect, target) {
  const strips = [
    [
      'bottom',
      {
        x: rect.x + EDGE_INSET_PX,
        y: rect.y + rect.height - EDGE_STRIP_PX,
        width: rect.width - EDGE_INSET_PX * 2,
        height: EDGE_STRIP_PX,
      },
    ],
    [
      'top',
      {
        x: rect.x + EDGE_INSET_PX,
        y: rect.y,
        width: rect.width - EDGE_INSET_PX * 2,
        height: EDGE_STRIP_PX,
      },
    ],
    [
      'left',
      {
        x: rect.x,
        y: rect.y + EDGE_INSET_PX,
        width: EDGE_STRIP_PX,
        height: rect.height - EDGE_INSET_PX * 2,
      },
    ],
    [
      'right',
      {
        x: rect.x + rect.width - EDGE_STRIP_PX,
        y: rect.y + EDGE_INSET_PX,
        width: EDGE_STRIP_PX,
        height: rect.height - EDGE_INSET_PX * 2,
      },
    ],
  ]

  for (const [label, clip] of strips) {
    const pixels = regionPixels(clip)
    const green = pixels.find(isStageGreen)

    if (green !== undefined) {
      throw new Error(
        `the run overlay shows accent green at the ${label} edge: ${JSON.stringify(green)}`,
      )
    }

    if (label !== 'bottom') {
      continue
    }

    const wrong = pixels.find((pixel) => {
      return !matchesTolerance(pixel, target)
    })

    if (wrong !== undefined) {
      throw new Error(
        `the run overlay bottom edge is not the overlay color: ${JSON.stringify(wrong)} not ${JSON.stringify(target)}`,
      )
    }
  }
}

async function startSmooth(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const opened = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === 'Smooth motion'
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The Tools menu has no Smooth motion item')
  }

  await driver.waitFor(`window.__e2e.exists('[data-smooth-panel]')`, WAIT_MS, 'the Smooth panel')

  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[data-smooth-panel] button')].find((node) => {
      return node.innerText.trim() === 'Smooth' && !node.disabled
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Smooth panel has no usable Smooth button')
  }

  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-edit-run][data-edit-run-current="true"]')`,
    WAIT_MS,
    'the selected run row',
  )

  if (await driver.evaluate(`window.__e2e.exists('[data-smooth-panel]')`)) {
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-smooth-panel]')`,
      WAIT_MS,
      'the Smooth panel to close',
    )
  }
}

/**
 * A selected video run fills the stage with the overlay, so no player chrome or accent green shows.
 */
async function videoRunOverlayCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e run overlay ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the seeded video tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

  await startSmooth(driver)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the video run overlay',
  )

  await driver.setViewport(context.width, context.height, DPR)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the video run overlay at DPR 2',
  )

  const rect = await stageRect(driver)

  if (rect === null) {
    throw new Error('The viewer has no media stage')
  }

  const hidden = await driver.evaluate(`(() => {
    const wrapper = document.querySelector('[role="dialog"] [data-run-hidden]')
    const video = document.querySelector('[role="dialog"] video')
    const bar = document.querySelector('[data-stage-overlay] [data-status-progress]')
    return {
      wrapper: wrapper === null ? null : getComputedStyle(wrapper).visibility,
      video: video === null ? null : getComputedStyle(video).visibility,
      hasEdgeBar: bar !== null,
    }
  })()`)

  if (hidden.wrapper !== 'hidden') {
    throw new Error(`The run overlay leaves the stage wrapper visible: ${JSON.stringify(hidden)}`)
  }

  if (hidden.video !== null && hidden.video !== 'hidden') {
    throw new Error(`The run overlay leaves the video visible: ${JSON.stringify(hidden)}`)
  }

  if (hidden.hasEdgeBar) {
    throw new Error('The run overlay still draws the accent edge progress bar')
  }

  const target = await surfaceColor(driver)
  const regionPixels = await screenshotPixels(driver)

  assertCorners(regionPixels, rect)
  assertEdges(regionPixels, rect, target)
}

export const widths = [1440]

export const globs = [
  'src/features/history/list/HistoryModalMedia.tsx',
  'src/features/history/status/StatusOverlay.tsx',
  'src/ui/MediaStage.tsx',
]

export const videoRunOverlayCases = [
  {
    name: 'tools/run-overlay-video',
    run: videoRunOverlayCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '12000' },
  },
]
