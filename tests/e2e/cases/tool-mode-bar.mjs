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
    await assertPrimaryText(driver, 'Upscale')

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
    await assertPrimaryText(driver, 'Upscale')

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
      `window.__e2e.text('[data-tool-bar-primary]').trim() === 'Upscale'`,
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
      await assertPrimaryText(driver, 'Upscale')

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
          const trigger = document.querySelector('[data-jobs-trigger]')
          return trigger !== null && Number(trigger.innerText.trim().split('\\n')[0]) >= ${String(index + 1)}
        })()`,
        WAIT_MS,
        `the jobs counter at ${String(index + 1)}`,
      )
    }

    await driver.click('[data-jobs-trigger]')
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

    await assertPrimaryText(driver, 'Smooth motion')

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

const GEOMETRY_TOLERANCE_PX = 0.5

function assertClose(left, right, label) {
  if (Math.abs(left - right) > GEOMETRY_TOLERANCE_PX) {
    throw new Error(`${label}: ${String(left)} is not ${String(right)}`)
  }
}

async function readBarGeometry(driver) {
  return driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    const surface = bar?.querySelector('[data-landmark="prompt-bar-surface"]') ?? null
    const body = bar?.querySelector('[data-landmark="prompt-bar-body"]') ?? null
    const button = bar?.querySelector('[data-landmark="generate-action"] button') ?? null
    const shape = bar?.querySelector('[data-liquid-shape]') ?? null
    if (bar === null || surface === null || body === null || button === null || shape === null) {
      return null
    }
    const surfaceBox = surface.getBoundingClientRect()
    const bodyBox = body.getBoundingClientRect()
    const buttonBox = button.getBoundingClientRect()
    const buttonStyle = getComputedStyle(button)
    return {
      surface: {
        right: surfaceBox.right,
        bottom: surfaceBox.bottom,
        radius: Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius),
      },
      body: {
        right: bodyBox.right,
        bottom: bodyBox.bottom,
        radius: Number.parseFloat(getComputedStyle(body).borderTopLeftRadius),
      },
      button: {
        right: buttonBox.right,
        bottom: buttonBox.bottom,
        radius: Number.parseFloat(buttonStyle.borderTopLeftRadius),
        text: button.innerText.trim(),
      },
      shape: {
        inset: Number.parseFloat(shape.dataset.liquidInset ?? 'NaN'),
        gap: Number.parseFloat(shape.dataset.liquidGap ?? 'NaN'),
        outerRadius: Number.parseFloat(shape.dataset.liquidOuterRadius ?? 'NaN'),
        panelRadius: Number.parseFloat(shape.dataset.liquidPanelRadius ?? 'NaN'),
        buttonRadius: Number.parseFloat(shape.dataset.liquidButtonRadius ?? 'NaN'),
      },
    }
  })()`)
}

function assertConcentricGeometry(view, label) {
  const barInset = view.body.right - view.button.right
  const barBottomInset = view.body.bottom - view.button.bottom
  const surfaceInset = view.surface.right - view.button.right

  assertClose(barInset, barBottomInset, `${label} bar right and bottom insets`)
  assertClose(view.button.radius, view.body.radius - barInset, `${label} outer bar corner radius`)
  assertClose(
    view.button.radius,
    view.surface.radius - surfaceInset,
    `${label} concentric button radius`,
  )
  assertClose(view.shape.inset, barInset, `${label} measured bar inset`)
  assertClose(view.shape.panelRadius, view.body.radius, `${label} panel radius`)
  assertClose(view.shape.buttonRadius, view.button.radius, `${label} button radius`)
  assertClose(view.shape.outerRadius, view.button.radius + barInset, `${label} outer radius`)

  return { rightInset: barInset, bottomInset: barBottomInset, buttonRadius: view.button.radius }
}

const CUTOUT_GAP_TOLERANCE_PX = 0.5
const CUTOUT_RADIUS_TOLERANCE_PX = 1
const CUTOUT_GAP_PX = 4
const CUTOUT_SCAN_EXTRA_PX = 3
const CUTOUT_RIM_PEAK_PROMINENCE = 8

function assertCutoutClose(actual, expected, tolerance, label) {
  if (!Number.isFinite(actual) || Math.abs(actual - expected) > tolerance) {
    throw new Error(
      `${label}: ${String(actual)} is not ${String(expected)} plus or minus ${String(tolerance)}`,
    )
  }
}

async function readCutoutGeometry(driver) {
  return driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    const surface = bar?.querySelector('[data-landmark="prompt-bar-surface"]') ?? null
    const body = bar?.querySelector('[data-landmark="prompt-bar-body"]') ?? null
    const button = bar?.querySelector('[data-landmark="generate-action"] button') ?? null
    if (bar === null || surface === null || body === null || button === null) {
      return null
    }
    const gap = ${CUTOUT_GAP_PX}
    const box = button.getBoundingClientRect()
    const style = getComputedStyle(button)
    const bodyBox = body.getBoundingClientRect()
    const surfaceBox = surface.getBoundingClientRect()
    return {
      dpr: window.devicePixelRatio,
      gap,
      cutoutRadius: Number.parseFloat(style.borderTopLeftRadius) + gap,
      text: button.innerText.trim(),
      button: {
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        radius: Number.parseFloat(style.borderTopLeftRadius),
      },
      body: {
        right: bodyBox.right,
        bottom: bodyBox.bottom,
        radius: Number.parseFloat(getComputedStyle(body).borderTopLeftRadius),
      },
      surface: {
        right: surfaceBox.right,
        bottom: surfaceBox.bottom,
        radius: Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius),
      },
    }
  })()`)
}

function luminanceAt(data, width, channels, x, y) {
  const offset = (y * width + x) * channels

  return (data[offset] + data[offset + 1] + data[offset + 2]) / 3
}

/**
 * Distance in CSS px of the brightest rim between two device px points.
 */
function brightestDistance(params) {
  const { data, width, height, channels, fromX, fromY, toX, toY, start, end } = params
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY))
  let best = null
  let bestDistance = null

  for (let index = 0; index <= steps; index += 1) {
    const ratio = steps === 0 ? 0 : index / steps
    const x = Math.round(fromX + (toX - fromX) * ratio)
    const y = Math.round(fromY + (toY - fromY) * ratio)

    if (x < 0 || y < 0 || x >= width || y >= height) {
      continue
    }

    const value = luminanceAt(data, width, channels, x, y)
    const distance = start + (end - start) * ratio

    if (best === null || value > best || (value === best && distance > bestDistance)) {
      best = value
      bestDistance = distance
    }
  }

  return bestDistance
}

/**
 * Counts bright local maxima along a straight device-pixel scan.
 */
function countRimPeaks(params) {
  const { data, width, height, channels, fromX, fromY, toX, toY } = params
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY))
  const values = []

  for (let index = 0; index <= steps; index += 1) {
    const ratio = steps === 0 ? 0 : index / steps
    const x = Math.round(fromX + (toX - fromX) * ratio)
    const y = Math.round(fromY + (toY - fromY) * ratio)

    if (x < 0 || y < 0 || x >= width || y >= height) {
      values.push(null)
      continue
    }

    values.push(luminanceAt(data, width, channels, x, y))
  }

  let peaks = 0
  let lastPeak = -10

  for (let index = 2; index < values.length - 2; index += 1) {
    const value = values[index]
    const before = values[index - 2]
    const after = values[index + 2]

    if (value === null || before === null || after === null) {
      continue
    }

    if (
      value - before >= CUTOUT_RIM_PEAK_PROMINENCE &&
      value - after >= CUTOUT_RIM_PEAK_PROMINENCE &&
      index - lastPeak > 2
    ) {
      peaks += 1
      lastPeak = index
    }
  }

  return peaks
}

async function measureCutout(file, view) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const dpr = view.dpr
  const button = view.button
  const scan = view.gap + CUTOUT_SCAN_EXTRA_PX
  const centerX = Math.round(((button.left + button.right) / 2) * dpr)
  const centerY = Math.round(((button.top + button.bottom) / 2) * dpr)
  const left = brightestDistance({
    data,
    width: info.width,
    height: info.height,
    channels: info.channels,
    fromX: Math.round((button.left - 1) * dpr),
    fromY: centerY,
    toX: Math.max(0, Math.round((button.left - scan) * dpr)),
    toY: centerY,
    start: 1,
    end: scan,
  })
  const top = brightestDistance({
    data,
    width: info.width,
    height: info.height,
    channels: info.channels,
    fromX: centerX,
    fromY: Math.round((button.top - 1) * dpr),
    toX: centerX,
    toY: Math.max(0, Math.round((button.top - scan) * dpr)),
    start: 1,
    end: scan,
  })

  if (left === null || top === null) {
    throw new Error(`The ${view.text} cut-out edge is missing`)
  }

  const cornerX = (button.left + button.radius) * dpr
  const cornerY = (button.top + button.radius) * dpr
  const distances = []

  for (let step = 0; step <= 4; step += 1) {
    const angle = Math.PI + (Math.PI / 2) * (step / 4)
    const dirX = Math.cos(angle)
    const dirY = Math.sin(angle)
    const from = button.radius + 1
    const to = button.radius + scan
    const distance = brightestDistance({
      data,
      width: info.width,
      height: info.height,
      channels: info.channels,
      fromX: Math.round(cornerX + dirX * from * dpr),
      fromY: Math.round(cornerY + dirY * from * dpr),
      toX: Math.round(cornerX + dirX * to * dpr),
      toY: Math.round(cornerY + dirY * to * dpr),
      start: from,
      end: to,
    })

    if (distance !== null) {
      distances.push(distance)
    }
  }

  if (distances.length < 3) {
    throw new Error(`The ${view.text} cut-out arc is missing`)
  }

  const rightPeaks = countRimPeaks({
    data,
    width: info.width,
    height: info.height,
    channels: info.channels,
    fromX: Math.round((view.body.right - 2) * dpr),
    fromY: centerY,
    toX: Math.round((view.surface.right + 2) * dpr),
    toY: centerY,
  })
  const bottomPeaks = countRimPeaks({
    data,
    width: info.width,
    height: info.height,
    channels: info.channels,
    fromX: centerX,
    fromY: Math.round((view.body.bottom - 2) * dpr),
    toX: centerX,
    toY: Math.round((view.surface.bottom + 2) * dpr),
  })

  return {
    leftGap: left,
    topGap: top,
    radius: distances.reduce((sum, value) => sum + value, 0) / distances.length,
    rightPeaks,
    bottomPeaks,
  }
}

async function assertActionCutout(context, label) {
  const { driver } = context

  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')

  const view = await readCutoutGeometry(driver)

  if (view === null) {
    throw new Error(`The ${label} cut-out geometry is missing`)
  }

  const file = await driver.captureScreenshot(`tool-mode-cutout-${label}-${String(context.width)}`)
  const measured = await measureCutout(file, view)

  console.log(`# cutout ${label} ${String(context.width)} ${JSON.stringify(measured)}`)
  assertCutoutClose(
    measured.leftGap,
    measured.topGap,
    CUTOUT_GAP_TOLERANCE_PX,
    `${label} left and top gap`,
  )
  assertCutoutClose(measured.leftGap, view.gap, CUTOUT_GAP_TOLERANCE_PX, `${label} left gap`)
  assertCutoutClose(measured.topGap, view.gap, CUTOUT_GAP_TOLERANCE_PX, `${label} top gap`)
  assertCutoutClose(
    measured.radius,
    view.cutoutRadius,
    CUTOUT_RADIUS_TOLERANCE_PX,
    `${label} cut-out radius`,
  )
  assertCutoutClose(measured.rightPeaks, 1, 0, `${label} right rim count`)
  assertCutoutClose(measured.bottomPeaks, 1, 0, `${label} bottom rim count`)

  await driver.setViewport(context.width, context.height)

  return measured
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
 * The action button sits concentric with the bar in tool mode, like Generate.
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

    const toolView = await readBarGeometry(driver)

    if (toolView === null) {
      throw new Error('The tool bar geometry is missing')
    }

    await assertActionCutout(context, 'restore')

    const toolNumbers = assertConcentricGeometry(toolView, 'tool action')

    for (const [tool, label] of [
      ['upscale', 'Upscale'],
      ['remove_background', 'Remove background'],
      ['blur_background', 'Blur background'],
      ['clean_up', 'Clean up'],
    ]) {
      await openToolPicker(driver, '[data-image-prompt-bar]')
      await pickTool(driver, tool)
      await assertPrimaryText(driver, label)

      if (tool === 'upscale' || tool === 'remove_background') {
        await assertActionCutout(context, tool)
      }
    }

    await openToolPicker(driver, '[data-image-prompt-bar]')
    await clickVisible(driver, '[data-demo-model]:not([data-tool-picker-row])')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-input]')`,
      WAIT_MS,
      'the normal prompt bar',
    )

    const normalView = await readBarGeometry(driver)

    if (normalView === null) {
      throw new Error('The normal bar geometry is missing')
    }

    const normalNumbers = assertConcentricGeometry(normalView, 'generate action')

    await assertActionCutout(context, 'generate')

    assertClose(toolNumbers.rightInset, normalNumbers.rightInset, 'tool and Generate right inset')
    assertClose(
      toolNumbers.buttonRadius,
      normalNumbers.buttonRadius,
      'tool and Generate button radius',
    )

    console.log(`# geometry ${JSON.stringify({ tool: toolNumbers, generate: normalNumbers })}`)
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
