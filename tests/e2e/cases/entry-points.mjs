import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installBuiltinModel, seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

const PANEL_OF = {
  Upscale: '[data-upscale-popover]',
  'Remove background': '[data-matting-popover]',
  'Smooth motion': '[data-smooth-panel]',
  Restore: '[data-restore-panel]',
  'Blur background': '[data-blur-panel]',
  'Depth map': '[data-depth-panel]',
  'Voice, music, effects': '[data-sound-panel]',
}

const IMAGE_TOOLS = [
  'Upscale',
  'Remove background',
  'Clean up',
  'Restore',
  'Blur background',
  'Depth map',
  'Mask',
]

const VIDEO_TOOLS = [
  'Upscale',
  'Remove background',
  'Restore',
  'Smooth motion',
  'Depth map',
  'Voice, music, effects',
]

function tileOf(id) {
  return `#history-item-${id}`
}

async function openMenu(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
}

async function menuLabels(driver) {
  return driver.evaluate(
    `window.__e2e.all('[data-tools-menu] [role="menuitem"]').map((node) => {
      return node.innerText.trim()
    })`,
  )
}

async function choose(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${label} menu item is not usable`)
  }
}

function sameLabels(actual, expected) {
  return actual.join(',') === expected.join(',')
}

async function imageEntryPoints(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e entry points ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tileOf(output.id)} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')

    await openMenu(driver)

    const labels = await menuLabels(driver)

    if (!sameLabels(labels, IMAGE_TOOLS)) {
      throw new Error(`Image Tools menu is ${labels.join(',')}`)
    }

    await choose(driver, 'Restore')
    await driver.waitFor(
      `window.__e2e.exists('[data-restore-panel]')`,
      WAIT_MS,
      'the Restore panel',
    )

    await driver.pressKey('Escape')
    await openMenu(driver)
    await choose(driver, 'Blur background')
    await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')

    await driver.pressKey('Escape')
    const isBeside = await driver.evaluate(
      `document.querySelector('[aria-label="Tools"]').nextElementSibling?.matches('[data-grade-open]') === true`,
    )

    if (!isBeside) {
      throw new Error('Adjust is not the next button after Tools')
    }

    await driver.clickLabel('Adjust')
    await driver.waitFor(`window.__e2e.exists('[data-grade-editor]')`, WAIT_MS, 'the Grade editor')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoEntryPoints(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e entry points ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
      WAIT_MS,
      'the seeded video tile',
    )

    await driver.click(`${tileOf(record.id)} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Tools"]')`,
      WAIT_MS,
      'the video Tools pill',
    )

    await openMenu(driver)

    const labels = await menuLabels(driver)

    if (!sameLabels(labels, VIDEO_TOOLS)) {
      throw new Error(`Video Tools menu is ${labels.join(',')}`)
    }

    await choose(driver, 'Smooth motion')
    await driver.waitFor(
      `window.__e2e.exists('[data-smooth-panel]')`,
      WAIT_MS,
      'the Smooth motion panel',
    )
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function viewerItemExists(driver, itemId) {
  const selector = `[data-viewer-item="${itemId}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(selector)})`,
    WAIT_MS,
    `the viewer on item ${itemId}`,
  )
}

async function chooseCardTool(context, params) {
  const { driver } = context
  const { itemId, label } = params
  const tile = tileOf(itemId)

  await driver.hover(tile)
  await driver.mouseClick(`${tile} [aria-label="More actions"]`)
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the card menu')

  const tagged = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[role="menuitem"]').find((node) => {
      return node.innerText.trim() === 'Tools'
    })
    if (trigger === undefined) return false
    trigger.dataset.e2eTools = '1'
    return true
  })()`)

  if (!tagged) {
    throw new Error('The card menu has no Tools submenu')
  }

  await driver.focus('[data-e2e-tools="1"]')
  await driver.pressKey('ArrowRight')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    WAIT_MS,
    `the ${label} submenu item`,
  )

  const chosen = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => {
      const rect = node.getBoundingClientRect()
      return node.innerText.trim() === ${JSON.stringify(label)} && rect.width > 0 && rect.height > 0
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!chosen) {
    throw new Error(`The ${label} tool is not usable`)
  }

  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(PANEL_OF[label])})`,
    WAIT_MS,
    `the ${label} panel`,
  )
}

async function assertViewerVideoPaused(driver) {
  await driver.waitFor(`window.__e2e.exists('[role="dialog"] video')`, WAIT_MS, 'the viewer video')

  const isPlaying = await driver.evaluate(
    `document.querySelector('[role="dialog"] video')?.paused === false`,
  )

  if (isPlaying) {
    throw new Error('The viewer started playback on open')
  }
}

async function closeViewerFully(driver) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const hasDialog = await driver.evaluate(`window.__e2e.exists('[role="dialog"]')`)

    if (!hasDialog) {
      return
    }

    await driver.pressKey('Escape')
    await new Promise((resolve) => {
      setTimeout(resolve, 200)
    })
  }

  throw new Error('The viewer did not close')
}

async function seedStack(server, record, output) {
  const rootId = randomUUID()
  const coverId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const file = `images/${output.file}`

  await fs.mkdir(dir, { recursive: true })

  const stack = {
    recordId: record.id,
    coverId,
    versions: [
      {
        id: rootId,
        parentId: null,
        toolId: 'original',
        file,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
      {
        id: coverId,
        parentId: rootId,
        toolId: 'upscale',
        file,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Upscale 2x',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
    ],
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })

  return coverId
}

async function videoCardTool(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e card tool video ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
      WAIT_MS,
      'the video tile',
    )

    await chooseCardTool(context, { itemId: record.id, label: 'Smooth motion' })
    await viewerItemExists(driver, record.id)
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoPlaybackGate(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e playback gate ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })
  const tile = tileOf(record.id)

  try {
    await installBuiltinModel(server, 'birefnet-lite')
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')

    // The grid tile opens the viewer paused.
    await driver.click(`${tile} [role="button"]`)
    await assertViewerVideoPaused(driver)
    await closeViewerFully(driver)

    // Every card-menu tool opens the viewer paused.
    for (const label of VIDEO_TOOLS) {
      await chooseCardTool(context, { itemId: record.id, label })
      await assertViewerVideoPaused(driver)
      await closeViewerFully(driver)
    }

    // The list row menu never starts playback either.
    await setView(driver, 'List')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the list row')
    await chooseCardTool(context, { itemId: record.id, label: 'Smooth motion' })
    await assertViewerVideoPaused(driver)
    await closeViewerFully(driver)
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function imageSecondOutputCardTool(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e card tool image ${String(Date.now())}`, {
    count: 2,
    presetId: 'seedream-5-0-lite',
    resolution: '2K',
  })
  const outputs = record.outputs.filter((entry) => {
    return entry.status === 'saved'
  })

  if (outputs.length < 2) {
    throw new Error(`The seeded image has ${String(outputs.length)} saved outputs, not 2`)
  }

  const second = outputs[1]

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(second.id))})`,
      WAIT_MS,
      'the second output tile',
    )

    await chooseCardTool(context, { itemId: second.id, label: 'Restore' })
    await viewerItemExists(driver, second.id)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function imageStackCardTool(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e card tool stack ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await seedStack(server, record, output)
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the stacked image tile',
    )

    await chooseCardTool(context, { itemId: output.id, label: 'Blur background' })
    await viewerItemExists(driver, output.id)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/player/**',
  'src/features/preview/**',
]

export const entryPointCases = [
  {
    name: 'tools/entry-points',
    run: imageEntryPoints,
    needsSeed: false,
  },
  {
    name: 'tools/entry-points-video',
    run: videoEntryPoints,
    needsSeed: false,
  },
  {
    name: 'tools/card-entry-video-no-version',
    run: videoCardTool,
    needsSeed: false,
  },
  {
    name: 'tools/card-entry-image-second-output',
    run: imageSecondOutputCardTool,
    needsSeed: false,
  },
  {
    name: 'tools/card-entry-image-stack',
    run: imageStackCardTool,
    needsSeed: false,
  },
  {
    name: 'tools/playback-gate-video',
    run: videoPlaybackGate,
    needsSeed: false,
    serverEnv: { UPSCALE_MOCK: '1' },
  },
]
