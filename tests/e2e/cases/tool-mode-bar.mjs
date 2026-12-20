import fs from 'node:fs/promises'

import sharp from 'sharp'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250
const IMAGE = await sharp({
  create: {
    width: 16,
    height: 16,
    channels: 3,
    background: { r: Date.now() % 256, g: 96, b: 192 },
  },
})
  .png()
  .toBuffer()
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function uploadFile(params) {
  const { server, name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }

  const items = await response.json()
  const upload = items[0]

  if (upload === undefined) {
    throw new Error(`Upload ${name}: no item returned`)
  }

  return upload
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function openToolPicker(driver, panel) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
}

/**
 * The Tools group must be the first section of the picker.
 */
async function assertToolsGroupFirst(driver) {
  const isFirst = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-tool-picker-row]')
    if (row === null) return false
    const group = row.parentElement
    const list = group?.parentElement
    return list !== null && list !== undefined && list.firstElementChild === group
  })()`)

  if (!isFirst) {
    throw new Error('The Tools group is not first in the picker')
  }
}

async function pickTool(driver, tool) {
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function chooseOption(driver, title) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('button').find((entry) => {
      return entry.getClientRects().length > 0 && entry.innerText.trim().startsWith(${JSON.stringify(title)})
    })
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No option ${title}`)
  }
}

async function assertModelChipFirst(driver, panel, optionLabel) {
  await driver.waitFor(
    `(() => {
      const panel = document.querySelector(${JSON.stringify(panel)})
      if (panel === null) return false
      const model = panel.querySelector('[aria-label="Tool model"]')
      if (model === null || model.innerText.trim() === '') return false
      return [...panel.querySelectorAll('button')].some((node) => {
        return (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(`${optionLabel}:`)})
      })
    })()`,
    WAIT_MS,
    `the model chip and the ${optionLabel} chip`,
  )

  const order = await driver.evaluate(`(() => {
    const panel = document.querySelector(${JSON.stringify(panel)})
    if (panel === null) return null
    const model = panel.querySelector('[aria-label="Tool model"]')
    const options = [...panel.querySelectorAll('button')].filter((node) => {
      const label = node.getAttribute('aria-label') ?? ''
      return node.getClientRects().length > 0 && label.startsWith(${JSON.stringify(`${optionLabel}:`)})
    })
    const option = options[0]
    if (model === null || option === undefined) return null
    return {
      modelText: model.innerText.trim(),
      isBefore: Boolean(model.compareDocumentPosition(option) & Node.DOCUMENT_POSITION_FOLLOWING),
    }
  })()`)

  if (order === null) {
    throw new Error(`Missing the model chip or the ${optionLabel} chip`)
  }

  if (order.modelText === '') {
    throw new Error('The model chip has no label')
  }

  if (!order.isBefore) {
    throw new Error(`The ${optionLabel} chip renders before the model chip`)
  }
}

async function appendVersion(params) {
  const { server, source, role, tool, inputs } = params
  const record = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role,
      engine: 'builtin',
      source,
      fromVersionId: null,
      inputs,
      origin: { kind: 'tool', tool, options: {} },
      destination: 'version',
    }),
  })
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const current = await server.api(`/api/tools/${record.id}`)

    if (current.status === 'completed') {
      return
    }

    if (current.status === 'failed' || current.status === 'cancelled') {
      throw new Error(`The warm up ${role} run is ${current.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The warm up ${role} run timed out`)
}

async function assertVersionChip(driver, panel, number) {
  const chip = `${panel} [data-tool-bar-input] [aria-label^="Version "]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(chip)})`,
    WAIT_MS,
    'the input version chip',
  )

  const label = await driver.evaluate(
    `document.querySelector(${JSON.stringify(chip)})?.getAttribute('aria-label') ?? ''`,
  )

  if (!label.startsWith(`Version ${String(number)},`)) {
    throw new Error(`The input version chip is ${label}`)
  }
}

async function assertInputTitle(driver, expected) {
  await driver.waitFor(
    `(() => {
      const title = document.querySelector('[data-tool-bar-input-title]')
      return title !== null && title.innerText.includes(${JSON.stringify(expected)})
    })()`,
    WAIT_MS,
    `the input title ${expected}`,
  )
}

async function assertInputTitleExcludes(driver, forbidden) {
  const title = await driver.evaluate(
    `document.querySelector('[data-tool-bar-input-title]')?.innerText ?? ''`,
  )

  if (title.includes(forbidden)) {
    throw new Error(`The input title shows the file name ${forbidden}`)
  }
}

const MODEL_TIER_LABELS = ['Fast', 'Balanced', 'Quality', 'Anime', 'Faces', 'Denoise', 'Colorize']

async function assertModelChipTier(driver, panel) {
  const label = await driver.evaluate(
    `document.querySelector(${JSON.stringify(`${panel} [aria-label="Tool model"]`)})?.innerText.trim() ?? ''`,
  )

  if (!MODEL_TIER_LABELS.includes(label)) {
    throw new Error(`The model chip label is ${label}`)
  }
}

async function assertInputThumb(driver) {
  const source = await driver.evaluate(`(() => {
    const thumb = document.querySelector('[data-tool-bar-input-thumb]')
    return thumb === null ? null : thumb.getAttribute('src')
  })()`)

  if (source === null) {
    throw new Error('The input has no thumbnail')
  }

  if (!source.startsWith('/api/')) {
    throw new Error(`The input thumbnail source is ${source}`)
  }
}

async function assertPrimaryText(driver, expected) {
  await driver.waitFor(
    `window.__e2e.text('[data-tool-bar-primary]').trim() === ${JSON.stringify(expected)}`,
    WAIT_MS,
    `the ${expected} verb`,
  )
}

async function assertToolChip(driver, scope, label) {
  await driver.waitFor(
    `(() => {
      const chip = document.querySelector(${JSON.stringify(`${scope} [data-model-chip]`)})
      return chip !== null && chip.innerText.includes(${JSON.stringify(label)})
    })()`,
    WAIT_MS,
    `the tool chip to name ${label}`,
  )
}

async function idsOf(server, route) {
  const page = await server.api(route)
  const items = Array.isArray(page.items) ? page.items : []

  return new Set(
    items.map((item) => {
      return item.id
    }),
  )
}

/**
 * Polls the new item and its edit stack until V1 and V2 are saved.
 */
async function versionCount(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
    return null
  })

  return Array.isArray(stack?.versions) ? stack.versions.length : 0
}

/**
 * Polls the source record until the run appends one version.
 */
async function waitForAppendedVersion(server, recordId, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
      return null
    })
    const versions = Array.isArray(stack?.versions) ? stack.versions : []

    if (versions.length > before) {
      return versions
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No new version on ${recordId}`)
}

/**
 * Polls the source record until the runs append the expected versions.
 */
async function waitForVersionCount(server, recordId, expected) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
      return null
    })
    const versions = Array.isArray(stack?.versions) ? stack.versions : []

    if (versions.length >= expected) {
      return versions
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Only ${String(await versionCount(server, recordId))} versions on ${recordId}`)
}

async function waitForVersionPair(server, route, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api(route)
    const items = Array.isArray(page.items) ? page.items : []
    const created = items.find((item) => {
      return !before.has(item.id)
    })

    if (created !== undefined) {
      const stack = await server.api(`/api/edits/${created.id}`).catch(() => {
        return null
      })
      const versions = stack?.versions ?? []

      if (versions.length === 2) {
        const [v1, v2] = versions

        if (v1.label !== 'Original') {
          throw new Error(`V1 label is ${String(v1.label)}`)
        }

        if (v2.parentId !== v1.id) {
          throw new Error('V2 does not descend from V1')
        }

        if (v1.file === v2.file) {
          throw new Error('V1 and V2 share one file')
        }

        return { created, stack }
      }
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No new item with V1 and V2 under ${route}`)
}

async function imageBarCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool bar ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const upload = await uploadFile({
    server,
    name: 'tool-bar-image.png',
    type: 'image/png',
    bytes: IMAGE,
  })

  const createdIds = []

  // Seed the queue records before the app loads, so the picker's first fetch
  // already lists them. The picker does not refetch an out-of-band seed.
  const [, recordB, recordC, recordD] = await Promise.all([
    appendVersion({
      server,
      role: 'upscale',
      tool: 'upscale',
      inputs: { scale: 2 },
      source: { recordKind: 'image', recordId: record.id },
    }),
    seedImage(server, `e2e tool bar B ${String(Date.now())}`, {
      presetId: 'gemini-3.1-flash-lite-image',
    }),
    // A title distinct from the default record keeps the picker label unique.
    seedImage(server, `e2e tool bar C ${String(Date.now())}`, {
      presetId: 'gemini-nano-banana-3',
      background: 'auto',
    }),
    seedImage(server, `e2e tool bar D ${String(Date.now())}`, {
      presetId: 'gemini-3-pro-image',
    }),
  ])

  createdIds.push(recordB.id, recordC.id, recordD.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await assertToolsGroupFirst(driver)
    await pickTool(driver, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool mode',
    )

    await assertModelChipFirst(driver, '[data-image-prompt-bar]', 'Target')
    await assertModelChipTier(driver, '[data-image-prompt-bar]')
    await assertPrimaryText(driver, 'GENERATE')

    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await assertInputTitle(driver, 'Saved image')
    await assertInputTitleExcludes(driver, upload.originalName)
    await assertInputThumb(driver)

    const beforeUpload = await idsOf(server, '/api/images?limit=100')
    await clickVisible(driver, '[data-tool-bar-primary]')

    const uploadRun = await waitForVersionPair(server, '/api/images?limit=100', beforeUpload)
    createdIds.push(uploadRun.created.id)

    await driver.clickText('Replace')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await assertInputTitle(driver, record.preset.title)
    await assertVersionChip(driver, '[data-image-prompt-bar]', 2)
    await assertInputThumb(driver)

    await driver.clickLabel('Target: 2x')
    await chooseOption(driver, '4x')
    await assertPrimaryText(driver, 'GENERATE')

    const before = await idsOf(server, '/api/images?limit=100')
    const beforeVersions = await versionCount(server, record.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${output.id}`)})`,
      WAIT_MS,
      'the source image card',
    )

    await clickVisible(driver, '[data-tool-bar-primary]')

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${output.id} [data-run-badge]`)})`,
      10_000,
      'the run badge on the source card',
    )

    const isBarIdle = await driver.evaluate(
      `window.__e2e.text('[data-tool-bar-primary]').trim() === 'GENERATE'`,
    )

    if (!isBarIdle) {
      throw new Error('The prompt bar did not free after Run')
    }

    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await idsOf(server, '/api/images?limit=100')
    const inserted = [...after].filter((id) => {
      return !before.has(id)
    })

    if (inserted.length > 0) {
      throw new Error(`The record input created a new item: ${inserted.join(', ')}`)
    }

    const queue = [
      { record: recordD, title: recordD.preset.title },
      { record: recordC, title: recordC.preset.title },
      { record: recordB, title: recordB.preset.title },
    ]
    const beforeQueue = new Map()

    for (const entry of queue) {
      beforeQueue.set(entry.record.id, await versionCount(server, entry.record.id))
    }

    for (const [index, entry] of queue.entries()) {
      await driver.clickText('Replace')
      await waitPicker(driver)
      await pickerTab(driver, 'Generations')
      await waitForLabel(driver, `Use ${entry.title} generation`, WAIT_MS)
      await driver.clickLabel(`Use ${entry.title} generation`)
      await assertInputTitle(driver, entry.title)

      await driver.waitFor(
        `document.querySelector('[data-tool-bar-primary]')?.disabled === false`,
        WAIT_MS,
        'the tool button ready',
      )
      await clickVisible(driver, '[data-tool-bar-primary]')
      await assertPrimaryText(driver, 'GENERATE')

      const isEnabled = await driver.evaluate(
        `document.querySelector('[data-tool-bar-primary]').disabled === false`,
      )

      if (!isEnabled) {
        throw new Error('The tool button disabled while its run was queued')
      }

      await driver.waitFor(
        `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
          return node.innerText.includes('Upscale queued')
        })`,
        10_000,
        'the queued toast',
      )

      // A stale toast can pass the check above. The counter only moves after
      // this run reached the client store.
      await driver.waitFor(
        `(() => {
          const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
          return trigger !== undefined && Number(trigger.innerText.trim().split('\\n')[0]) >= ${String(index + 1)}
        })()`,
        WAIT_MS,
        `the jobs counter at ${String(index + 1)}`,
      )
    }

    const clicked = await driver.evaluate(`(() => {
      const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
      if (trigger === undefined) return false
      trigger.click()
      return true
    })()`)

    if (!clicked) {
      throw new Error('No visible jobs trigger')
    }

    await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')

    const queuedRows = await driver.evaluate(
      `[...document.querySelectorAll('[data-job-row] span.truncate')].map((title) => title.innerText.trim())`,
    )
    const upscaleRows = queuedRows.filter((title) => title === 'Upscale')

    if (upscaleRows.length < 3) {
      const counts = await Promise.all(
        queue.map(async (entry) => {
          return `${entry.record.id.slice(0, 6)}:${String(await versionCount(server, entry.record.id))}`
        }),
      )

      const tools = await server.api('/api/tools')
      const runs = tools.map((tool) => {
        return `${tool.role}:${tool.status}:${String(tool.source?.recordId ?? '')}`
      })

      throw new Error(
        `The jobs popover lists ${String(upscaleRows.length)} queued runs ` +
          `(${queuedRows.join(', ')}; ${counts.join(' ')}; ${runs.join(' ')})`,
      )
    }

    await driver.pressKey('Escape')

    for (const entry of queue) {
      await waitForVersionCount(
        server,
        entry.record.id,
        (beforeQueue.get(entry.record.id) ?? 0) + 1,
      )
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-bar-image')}`)
  } finally {
    for (const id of createdIds) {
      await server.api(`/api/images/${id}`, { method: 'DELETE' }).catch(() => null)
    }

    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function videoBarCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e tool bar video ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await appendVersion({
    server,
    role: 'smooth_motion',
    tool: 'smooth_motion',
    inputs: { mode: '2x' },
    source: { recordKind: 'video', recordId: record.id },
  })
  const upload = await uploadFile({
    server,
    name: 'tool-bar-video.mp4',
    type: 'video/mp4',
    bytes: VIDEO,
  })

  const createdIds = []

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'List')
    await openToolPicker(driver, '[data-generator-panel]')
    await assertToolsGroupFirst(driver)
    await pickTool(driver, 'smooth_motion')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool mode',
    )

    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode] [aria-label="Tool model"]')`,
      15_000,
      'the video tool model chip',
    )

    await assertPrimaryText(driver, 'GENERATE')
    await assertToolChip(driver, '[data-video-tool-mode]', 'Smooth motion')

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await assertInputTitle(driver, 'Saved video')
    await assertInputTitleExcludes(driver, upload.originalName)
    await assertInputThumb(driver)

    const beforeUpload = await idsOf(server, '/api/generations?limit=100')
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    const uploadRun = await waitForVersionPair(server, '/api/generations?limit=100', beforeUpload)
    createdIds.push(uploadRun.created.id)

    await driver.clickText('Replace')
    await waitPicker(driver)
    await pickerTab(driver, 'Video generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)
    await assertInputTitle(driver, record.preset.title)
    await assertVersionChip(driver, '[data-video-tool-mode]', 2)
    await assertInputThumb(driver)

    const before = await idsOf(server, '/api/generations?limit=100')
    const beforeVersions = await versionCount(server, record.id)
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${record.id} [data-edit-run]`)})`,
      10_000,
      'the running row on the source card',
    )

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${record.id} [data-run-badge]`)})`,
      10_000,
      'the run badge on the source card',
    )

    await waitForAppendedVersion(server, record.id, beforeVersions)

    const after = await idsOf(server, '/api/generations?limit=100')
    const inserted = [...after].filter((id) => {
      return !before.has(id)
    })

    if (inserted.length > 0) {
      throw new Error(`The record input created a new item: ${inserted.join(', ')}`)
    }

    console.log(`# screenshot ${await driver.captureScreenshot('tool-mode-bar-video')}`)
  } finally {
    for (const id of createdIds) {
      await server.api(`/api/generations/${id}`, { method: 'DELETE' }).catch(() => null)
    }

    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/image-generator/**',
  'src/features/generator/**',
  'src/server/jobs/tool-**',
]

const RIM_PATH_TOLERANCE_PX = 1
const RIM_RADIUS_TOLERANCE_PX = 0.5
const RIM_CROP_DIFF_LIMIT = 2

function assertClose(actual, expected, tolerance, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    throw new Error(
      `${label}: ${String(actual)} is not ${String(expected)} plus or minus ${String(tolerance)}`,
    )
  }
}

async function waitForLiquid(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-rim[d]')`,
    WAIT_MS,
    'the liquid rim path',
  )
}

/**
 * Field, button, and liquid rim boxes in CSS px plus the rim dataset.
 */
async function readRimGeometry(driver) {
  return driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    const field = bar?.querySelector('[data-image-prompt-input], [data-tool-bar-input]') ?? null
    const button = bar?.querySelector('[data-landmark="generate-action"] button') ?? null
    const shape = bar?.querySelector('[data-liquid-shape]') ?? null
    if (bar === null || field === null || button === null || shape === null) {
      return null
    }
    const fieldBox = field.getBoundingClientRect()
    const buttonBox = button.getBoundingClientRect()
    const shapeBox = shape.getBoundingClientRect()
    const buttonStyle = getComputedStyle(button)
    return {
      dpr: window.devicePixelRatio,
      label: button.innerText.trim(),
      field: {
        left: fieldBox.left,
        top: fieldBox.top,
        right: fieldBox.right,
        bottom: fieldBox.bottom,
        height: fieldBox.height,
        radius: Number.parseFloat(getComputedStyle(field).borderTopLeftRadius),
      },
      button: {
        left: buttonBox.left,
        top: buttonBox.top,
        right: buttonBox.right,
        bottom: buttonBox.bottom,
        width: buttonBox.width,
        height: buttonBox.height,
        radius: Number.parseFloat(buttonStyle.borderTopLeftRadius),
        paddingLeft: Number.parseFloat(buttonStyle.paddingLeft),
        paddingRight: Number.parseFloat(buttonStyle.paddingRight),
      },
      shape: {
        left: shapeBox.left,
        top: shapeBox.top,
        right: shapeBox.right,
        bottom: shapeBox.bottom,
        width: shapeBox.width,
        height: shapeBox.height,
      },
      liquid: {
        inset: Number.parseFloat(shape.dataset.liquidInset ?? 'NaN'),
        panelRadius: Number.parseFloat(shape.dataset.liquidPanelRadius ?? 'NaN'),
        buttonRadius: Number.parseFloat(shape.dataset.liquidButtonRadius ?? 'NaN'),
        rimCount: shape.querySelectorAll('.liquid-rim').length,
      },
    }
  })()`)
}

/**
 * Rule 1: the bar keeps the 8e86a8bba rim, one stroke one inset outside the
 * field and the button.
 */
function assertBaselineRim(view, label) {
  const { field, button, shape, liquid } = view

  if (!Number.isFinite(liquid.inset) || liquid.inset <= 0) {
    throw new Error(`${label} has no rim inset`)
  }

  assertClose(shape.left, field.left - liquid.inset, RIM_PATH_TOLERANCE_PX, `${label} rim left`)
  assertClose(shape.top, field.top - liquid.inset, RIM_PATH_TOLERANCE_PX, `${label} rim top`)
  assertClose(
    shape.right,
    Math.max(field.right, button.right) + liquid.inset,
    RIM_PATH_TOLERANCE_PX,
    `${label} rim right`,
  )
  assertClose(
    shape.bottom,
    button.bottom + liquid.inset,
    RIM_PATH_TOLERANCE_PX,
    `${label} rim bottom`,
  )
  assertClose(button.right, field.right, RIM_PATH_TOLERANCE_PX, `${label} button right edge`)
  assertClose(
    liquid.panelRadius,
    field.radius + liquid.inset,
    RIM_RADIUS_TOLERANCE_PX,
    `${label} rim field radius`,
  )
  assertClose(
    liquid.buttonRadius,
    button.radius + liquid.inset,
    RIM_RADIUS_TOLERANCE_PX,
    `${label} rim button radius`,
  )

  if (liquid.rimCount !== 1) {
    throw new Error(`${label} draws ${String(liquid.rimCount)} rims`)
  }
}

/**
 * Rule 2: the tool action button keeps the normal Generate box, height, top
 * offset, padding, and radius. Only the label and the width may differ.
 */
function assertSameActionBox(tool, normal) {
  const label = `the ${tool.label} action and Generate`

  assertClose(tool.button.bottom, normal.button.bottom, RIM_PATH_TOLERANCE_PX, `${label} bottom`)
  assertClose(tool.button.right, normal.button.right, RIM_PATH_TOLERANCE_PX, `${label} right`)
  assertClose(tool.button.height, normal.button.height, RIM_PATH_TOLERANCE_PX, `${label} height`)
  assertClose(tool.button.radius, normal.button.radius, RIM_RADIUS_TOLERANCE_PX, `${label} radius`)
  assertClose(
    tool.button.paddingLeft,
    normal.button.paddingLeft,
    RIM_PATH_TOLERANCE_PX,
    `${label} left padding`,
  )
  assertClose(
    tool.button.paddingRight,
    normal.button.paddingRight,
    RIM_PATH_TOLERANCE_PX,
    `${label} right padding`,
  )
  assertClose(tool.field.left, normal.field.left, RIM_PATH_TOLERANCE_PX, `${label} field left`)
  assertClose(tool.field.right, normal.field.right, RIM_PATH_TOLERANCE_PX, `${label} field right`)
  assertClose(tool.shape.left, normal.shape.left, RIM_PATH_TOLERANCE_PX, `${label} rim left edge`)
  assertClose(tool.shape.right, normal.shape.right, RIM_PATH_TOLERANCE_PX, `${label} rim right`)
  assertClose(tool.shape.bottom, normal.shape.bottom, RIM_PATH_TOLERANCE_PX, `${label} rim bottom`)
}

function rimLuminance(data, index) {
  return (data[index] + data[index + 1] + data[index + 2]) / 3
}

/**
 * The left rim strip window in device pixels, above the field's bottom corner.
 * The tool input card radius (18) differs from the normal field radius (8), so
 * the reach follows the larger corner.
 */
function sharedStripWindow(tool, normal) {
  const width = Math.max(1, Math.round((normal.liquid.inset + 2) * normal.dpr))
  const height = Math.round(Math.min(24, tool.field.height, normal.field.height) * normal.dpr)
  const reach = Math.max(tool.field.radius, normal.field.radius) + normal.liquid.inset + 2
  const bottom = Math.min(tool.field.bottom, normal.field.bottom)
  const top = Math.round((bottom - reach) * normal.dpr) - height

  if (height <= 0) {
    throw new Error('The rim strip height is empty')
  }

  return { width, height, top }
}

async function readRimStrip(file, view, window) {
  const meta = await sharp(file).metadata()
  const left = Math.max(0, Math.round((view.field.left - view.liquid.inset - 2) * view.dpr))
  const cropWidth = Math.min(window.width, meta.width - left)
  const cropHeight = Math.min(window.height, meta.height - window.top)

  if (window.top < 0 || cropWidth <= 0 || cropHeight <= 0) {
    throw new Error('The rim strip crop is outside the screenshot')
  }

  return sharp(file)
    .extract({ left, top: window.top, width: cropWidth, height: cropHeight })
    .raw()
    .toBuffer({ resolveWithObject: true })
}

/**
 * Difference in left rim stroke contrast over its local backdrop, sampled on
 * the same shared segment above the corner.
 */
async function rimStrokeDiff(toolFile, normalFile, tool, normal) {
  const window = sharedStripWindow(tool, normal)
  const toolCrop = await readRimStrip(toolFile, tool, window)
  const normalCrop = await readRimStrip(normalFile, normal, window)

  const contrastOf = (image) => {
    const { width, height, channels } = image.info
    const columnMeans = []

    for (let x = 0; x < width; x += 1) {
      let sum = 0

      for (let y = 0; y < height; y += 1) {
        sum += rimLuminance(image.data, (y * width + x) * channels)
      }

      columnMeans.push(sum / height)
    }

    // The stroke is the brightest run. Rank the columns so a vertical shadow
    // gradient cancels between the stroke and the backdrop.
    const ranked = columnMeans
      .map((value, index) => ({ value, index }))
      .sort((first, second) => second.value - first.value)
    const strokeCount = Math.max(1, Math.round(width / 3))
    const isStroke = new Set(ranked.slice(0, strokeCount).map((entry) => entry.index))
    const rowContrasts = []

    for (let y = 0; y < height; y += 1) {
      let stroke = 0
      let backdrop = 0
      let strokeTotal = 0
      let backdropTotal = 0

      for (let x = 0; x < width; x += 1) {
        const value = rimLuminance(image.data, (y * width + x) * channels)

        if (isStroke.has(x)) {
          stroke += value
          strokeTotal += 1
          continue
        }

        backdrop += value
        backdropTotal += 1
      }

      if (strokeTotal === 0 || backdropTotal === 0) {
        continue
      }

      rowContrasts.push(stroke / strokeTotal - backdrop / backdropTotal)
    }

    if (rowContrasts.length === 0) {
      return 0
    }

    // The median ignores a row where an icon or the corner reaches the crop.
    rowContrasts.sort((first, second) => first - second)

    return rowContrasts[Math.floor(rowContrasts.length / 2)]
  }

  return Math.abs(contrastOf(toolCrop) - contrastOf(normalCrop))
}

async function pickGenerationSource(driver, title) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await waitForLabel(driver, `Use ${title} generation`, WAIT_MS)
  await driver.clickLabel(`Use ${title} generation`)
}

/**
 * The selected image and version survive every tool switch, and the run uses it.
 */
async function sourceKeepsCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool source ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  await appendVersion({
    server,
    role: 'upscale',
    tool: 'upscale',
    inputs: { scale: 2 },
    source: { recordKind: 'image', recordId: record.id },
  })

  const stack = await server.api(`/api/edits/${record.id}`)
  const selectedVersionId = stack.coverId

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'restore')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="restore"]')`,
      WAIT_MS,
      'the restore tool mode',
    )

    await pickGenerationSource(driver, record.preset.title)
    await assertVersionChip(driver, '[data-image-prompt-bar]', 2)

    for (const tool of ['upscale', 'blur_background', 'remove_background', 'restore']) {
      await openToolPicker(driver, '[data-image-prompt-bar]')
      await pickTool(driver, tool)
      await driver.waitFor(
        `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="${tool}"]')`,
        WAIT_MS,
        `the ${tool} tool mode`,
      )
      await assertVersionChip(driver, '[data-image-prompt-bar]', 2)
    }

    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')

    const versions = await waitForVersionCount(server, record.id, 3)
    const created = versions.find((entry) => {
      return entry.parentId === selectedVersionId
    })

    if (created === undefined) {
      throw new Error('The run did not append a version under the selected source version')
    }

    console.log(
      `# kept source ${selectedVersionId} across four tools, new version ${created.id} descends from it`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

/**
 * The tool action button keeps the normal Generate box and both bars keep the
 * restored 8e86a8bba rim.
 */
async function actionGeometryCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool geometry ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const upload = await uploadFile({
    server,
    name: 'tool-geometry.png',
    type: 'image/png',
    bytes: IMAGE,
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openToolPicker(driver, '[data-image-prompt-bar]')
    await pickTool(driver, 'restore')
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)

    await driver.setViewport(context.width, context.height, 2)
    await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
    await waitForLiquid(driver)

    const toolViews = []
    let restoreView = null
    let toolFile = null

    for (const [tool, label] of [
      ['restore', 'Restore'],
      ['upscale', 'Upscale'],
      ['remove_background', 'Remove background'],
      ['blur_background', 'Blur background'],
      ['clean_up', 'Clean up'],
    ]) {
      if (tool !== 'restore') {
        await openToolPicker(driver, '[data-image-prompt-bar]')
        await pickTool(driver, tool)
        await assertPrimaryText(driver, 'GENERATE')
      }

      await waitForLiquid(driver)

      const view = await readRimGeometry(driver)

      if (view === null) {
        throw new Error(`The ${label} tool bar geometry is missing`)
      }

      assertBaselineRim(view, `the ${label} tool bar`)
      toolViews.push(view)

      if (tool === 'restore') {
        restoreView = view
        toolFile = await driver.captureScreenshot(`tool-mode-bar-tool-${String(context.width)}`)
      }
    }

    await openToolPicker(driver, '[data-image-prompt-bar]')
    await clickVisible(driver, '[data-demo-model]:not([data-tool-picker-row])')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-input]')`,
      WAIT_MS,
      'the normal prompt bar',
    )
    await waitForLiquid(driver)

    const normalView = await readRimGeometry(driver)

    if (normalView === null) {
      throw new Error('The normal bar geometry is missing')
    }

    assertBaselineRim(normalView, 'the normal bar')

    const normalFile = await driver.captureScreenshot(
      `tool-mode-bar-normal-${String(context.width)}`,
    )

    for (const view of toolViews) {
      assertSameActionBox(view, normalView)
    }

    if (restoreView === null || toolFile === null) {
      throw new Error('The Restore tool screenshot is missing')
    }

    // The rim is a 10% white stroke over a translucent bar, so its pixels track
    // the backdrop. The stable invariant is the stroke contrast over its own
    // backdrop, not absolute strip pixels.
    const strokeDiff = await rimStrokeDiff(toolFile, normalFile, restoreView, normalView)

    if (strokeDiff > RIM_CROP_DIFF_LIMIT) {
      throw new Error(
        `the tool rim stroke is ${strokeDiff.toFixed(2)} levels off the normal bar, limit ${String(RIM_CROP_DIFF_LIMIT)}`,
      )
    }

    console.log(
      `# rim geometry ${JSON.stringify({
        tool: {
          label: restoreView.label,
          width: restoreView.button.width,
          height: restoreView.button.height,
          radius: restoreView.button.radius,
          right: restoreView.button.right,
          bottom: restoreView.button.bottom,
        },
        normal: {
          label: normalView.label,
          width: normalView.button.width,
          height: normalView.button.height,
          radius: normalView.button.radius,
          right: normalView.button.right,
          bottom: normalView.button.bottom,
        },
        strokeDiff,
      })}`,
    )

    await driver.setViewport(context.width, context.height)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const toolModeBarCases = [
  {
    name: 'tools/tool-mode-bar-image',
    run: imageBarCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '1600' },
  },
  {
    name: 'tools/tool-mode-bar-video',
    run: videoBarCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '4000' },
  },
  {
    name: 'tools/tool-mode-source-keeps',
    run: sourceKeepsCase,
  },
  {
    name: 'tools/tool-mode-action-geometry',
    run: actionGeometryCase,
  },
]
