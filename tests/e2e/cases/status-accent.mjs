import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo, waitRecord } from '../lib/server.mjs'

const WAIT_MS = 60_000
const DPR = 2
const RING_SAMPLE_INSET = 0.2
const PROOF_PHASE = process.argv.includes('--proof-after') ? 'after' : 'before'

function tileOf(itemId) {
  return `#history-item-${itemId}`
}

// Accent green reads as a channel gap no neutral gray reaches.
function isAccentGreen(pixel) {
  const [red, green, blue] = pixel

  return green >= 45 && green - red >= 20 && green - blue >= 20
}

function videoBody(prompt) {
  return {
    presetId: 'wan-3.0',
    tab: 'references',
    prompt,
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '480p',
    frames: { start: null, end: null },
    references: [],
    seed: null,
  }
}

async function screenshotPixels(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const viewportWidth = await driver.evaluate('window.innerWidth')
  const scale = info.width / viewportWidth

  return function regionPixels(rect) {
    const left = Math.round(rect.x * scale)
    const top = Math.round(rect.y * scale)
    const width = Math.max(1, Math.round(rect.width * scale))
    const height = Math.max(1, Math.round(rect.height * scale))
    const pixels = []

    for (let y = top; y < top + height; y += 1) {
      for (let x = left; x < left + width; x += 1) {
        const offset = (y * info.width + x) * info.channels
        pixels.push([data[offset], data[offset + 1], data[offset + 2]])
      }
    }

    return pixels
  }
}

async function pendingRect(driver) {
  return driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[role="dialog"] [data-pending-effect]')].find((entry) => {
      return entry.getClientRects().length > 0
    })
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

function assertAccentRing(regionPixels, rect) {
  if (rect.width < 40 || rect.height < 40) {
    throw new Error(`the ring box is too small to sample: ${JSON.stringify(rect)}`)
  }

  const inset = { x: rect.width * RING_SAMPLE_INSET, y: rect.height * RING_SAMPLE_INSET }
  const pixels = regionPixels({
    x: rect.x + inset.x,
    y: rect.y + inset.y,
    width: rect.width - inset.x * 2,
    height: rect.height - inset.y * 2,
  })
  const green = pixels.filter(isAccentGreen)

  if (green.length < 12) {
    throw new Error(
      `the ring has ${String(green.length)} accent green pixels, so the tone is not accent`,
    )
  }
}

async function openRunningViewer(context) {
  const { driver } = context

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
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
    const button = document.querySelector('[data-smooth-panel] [data-tool-primary]')
    if (button === null || button.disabled) return false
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
  }

  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the run overlay',
  )
}

/**
 * A live tool run keeps the accent ring and the pill gap between icon and label.
 */
async function runRingCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e run ring ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await openApp(context)
  await openRunningViewer(context)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the seeded video tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

  await startSmooth(driver)
  await driver.setViewport(context.width, context.height, DPR)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the run overlay at DPR 2',
  )

  const gap = await driver.evaluate(`(() => {
    const label = document.querySelector('[data-stage-overlay] [data-status-label]')
    if (label === null) return null
    const icon = label.parentElement.querySelector('svg, [role="status"]')
    if (icon === null) return null
    const mark = icon.getBoundingClientRect()
    const text = label.getBoundingClientRect()
    return { gap: text.left - mark.right, markWidth: mark.width, textWidth: text.width }
  })()`)

  if (gap === null) {
    throw new Error('The run badge has no icon and label')
  }

  if (gap.textWidth < 1 || gap.markWidth < 1) {
    throw new Error(`The run badge hides the icon or the label: ${JSON.stringify(gap)}`)
  }

  if (gap.gap < 4) {
    throw new Error(`The run badge gap is ${String(gap.gap)}px, expected the gap token`)
  }

  const rect = await pendingRect(driver)

  if (rect === null) {
    throw new Error('The run overlay has no pending effect')
  }

  const regionPixels = await screenshotPixels(driver, 'status-run-badge')
  assertAccentRing(regionPixels, rect)
}

/**
 * A live generation keeps the accent ring, not the waiting gray.
 */
async function generationRingCase(context) {
  const { driver, server } = context
  const created = await server.api('/api/generations', {
    method: 'POST',
    body: JSON.stringify(videoBody(`e2e generation ring ${String(Date.now())}`)),
  })

  await waitRecord(
    server,
    '/api/generations',
    created.id,
    (record) => {
      return record.status === 'in_progress'
    },
    'generating video',
  )

  await openApp(context)
  await openRunningViewer(context)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(created.id))})`,
    WAIT_MS,
    'the generating video tile',
  )
  await driver.click(`${tileOf(created.id)} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the generation overlay',
  )
  await driver.setViewport(context.width, context.height, DPR)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
    WAIT_MS,
    'the generation overlay at DPR 2',
  )

  const rect = await pendingRect(driver)

  if (rect === null) {
    throw new Error('The generation overlay has no pending effect')
  }

  const regionPixels = await screenshotPixels(driver, 'status-generation-ring')
  assertAccentRing(regionPixels, rect)
}

async function chooseTool(driver, label) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const found = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!found) {
    throw new Error(`No usable ${label} menu item`)
  }
}

async function upscaleRingCase(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, `e2e upscale ring ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })
  const tile = tileOf(record.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await chooseTool(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel',
    )
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'the upscale run button',
    )
    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-status-pill] [role="img"]')`,
      WAIT_MS,
      'the status pill progress ring',
    )
    const file = await driver.captureScreenshot(
      `status-upscale-ring-${PROOF_PHASE}-${String(width)}`,
    )

    console.log(`# screenshot ${file}`)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/features/history/status/status-view.ts',
  'src/features/history/status/StatusPill.tsx',
  'src/features/history/status/PendingEffect.tsx',
  'src/features/history/status/status-tone.ts',
  'src/features/generator/**',
  'src/features/tools/**',
  'src/ui/ProgressRing.tsx',
]

export const statusAccentCases = [
  {
    name: 'status/ring-accent-run',
    run: runRingCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '20000' },
  },
  {
    name: 'status/ring-accent-generation',
    run: generationRingCase,
    serverEnv: { E2E_MOCK_QUEUE_MS: '0', E2E_MOCK_GENERATE_MS: '60000' },
  },
  {
    name: 'status/upscale-ring',
    run: upscaleRingCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_TOOL_FRAME_HOLD_MS: '30' },
  },
]
