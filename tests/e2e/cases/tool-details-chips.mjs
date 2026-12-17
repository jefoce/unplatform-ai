import sharp from 'sharp'

import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const TOOL_WAIT_MS = 60_000
const POLL_MS = 250
const TOLERANCE = 0.5

const PANEL = `document.querySelector('[role="dialog"] [data-details-panel]')`

/**
 * Text insets and vertical offset for every static chip in the open panel.
 */
const CHIP_METRICS = `(() => {
  const chips = [...document.querySelectorAll(
    '[role="dialog"] [data-details-panel] [data-tool-setting], ' +
      '[role="dialog"] [data-details-panel] [data-price-pill]',
  )]

  return chips.map((chip) => {
    const range = document.createRange()
    range.selectNodeContents(chip)
    const text = range.getBoundingClientRect()
    const box = chip.getBoundingClientRect()

    return {
      text: (chip.textContent ?? '').trim(),
      leftInset: text.left - box.left,
      rightInset: box.right - text.right,
      textCenterY: text.top + text.height / 2,
      boxCenterY: box.top + box.height / 2,
    }
  })
})()`

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function uploadImage(server, name) {
  const bytes = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 82, g: 120, b: 168 } },
  })
    .png()
    .toBuffer()

  const form = new FormData()

  form.append('file', new Blob([bytes], { type: 'image/png' }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name} failed: ${String(response.status)}`)
  }

  const items = await response.json()

  return items[0]
}

async function waitTool(server, id) {
  const deadline = Date.now() + TOOL_WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run ${id} ended ${record.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function openToolPanel(context) {
  const { server, driver } = context
  const upload = await uploadImage(server, `chips-source-${String(Date.now())}.png`)

  const run = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'upscale',
      engine: 'builtin',
      source: { uploadId: upload.id },
      fromVersionId: null,
      inputs: { scale: 2 },
      origin: { kind: 'tool', tool: 'upscale', options: {} },
      destination: 'new-item',
    }),
  })

  const finished = await waitTool(server, run.id)
  const saved = await server.api(`/api/images/${finished.savedAs}`)
  const outputId = saved.outputs[0]?.id

  if (typeof outputId !== 'string') {
    throw new Error('The local upscale saved no output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the saved upscale tile',
  )

  const opened = await driver.evaluate(`(() => {
    const row = document.querySelector('#history-item-${outputId}')
    const button = row?.querySelector('[role="button"][aria-label="Open image details"]')
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The saved upscale tile has no open details control')
  }

  await driver.waitFor(`${PANEL} !== null`, WAIT_MS, 'the tool details panel')
}

async function panelState(driver) {
  return driver.evaluate(`(() => {
    const panel = ${PANEL}
    if (panel === null) return null

    const badges = [...panel.querySelectorAll('[data-tool-setting]')].map((node) => {
      return (node.textContent ?? '').trim()
    })
    const aspectText = [...panel.querySelectorAll('span')].filter((node) => {
      return /^\\d+:\\d+$/.test((node.textContent ?? '').trim())
    })

    return {
      badges,
      inputThumbs: panel.querySelectorAll('[data-input-thumbs]').length,
      sourceRows: panel.querySelectorAll('[data-tool-source-row]').length,
      sourceThumbs: panel.querySelectorAll('[data-tool-source-row] img').length,
      settingRows: panel.querySelectorAll('[data-details-settings], [data-image-settings]').length,
      aspectText: aspectText.length,
    }
  })()`)
}

function assertPanel(state) {
  if (state === null) {
    throw new Error('The tool details panel is missing')
  }

  if (state.badges.length === 0) {
    throw new Error('The tool details panel shows no tool badges')
  }

  if (state.inputThumbs !== 0) {
    throw new Error(`The tool details panel rendered ${String(state.inputThumbs)} reference thumbs`)
  }

  if (state.sourceRows !== 1 || state.sourceThumbs !== 1) {
    throw new Error(
      `The tool details panel shows ${String(state.sourceRows)} source rows and ${String(state.sourceThumbs)} thumbs`,
    )
  }

  if (state.settingRows !== 0) {
    throw new Error('The tool details panel kept the generation settings')
  }

  if (state.aspectText !== 0) {
    throw new Error('The tool details panel shows an aspect chip')
  }
}

function assertGeometry(metrics) {
  if (metrics.length === 0) {
    throw new Error('No static chips in the tool details panel')
  }

  for (const metric of metrics) {
    const insetDelta = Math.abs(metric.leftInset - metric.rightInset)
    const centerDelta = Math.abs(metric.textCenterY - metric.boxCenterY)

    if (insetDelta > TOLERANCE) {
      throw new Error(
        `${metric.text} has ${String(metric.leftInset)} left and ${String(metric.rightInset)} right inset`,
      )
    }

    if (centerDelta > TOLERANCE) {
      throw new Error(`${metric.text} sits ${String(centerDelta)} px off the chip center`)
    }
  }
}

async function toolDetailsChipCase(context) {
  const { driver } = context

  await openToolPanel(context)

  const state = await panelState(driver)

  assertPanel(state)
  assertGeometry(await driver.evaluate(CHIP_METRICS))
}

export const widths = [1440, 2560]

export const globs = [
  'src/ui/Chip.tsx',
  'src/features/history/details/**',
  'src/features/shared/aspect-label.ts',
]

export const toolDetailsChipCases = [
  {
    name: 'details/tool-chips',
    run: toolDetailsChipCase,
    needsSeed: false,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
