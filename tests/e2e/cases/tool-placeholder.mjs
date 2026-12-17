import fs from 'node:fs/promises'

import { isNil } from 'lodash-es'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from '../lib/dom.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250
// Outlasts the card render at queue time. Both placeholder cases share it so one server serves both.
const HOLD_MS = 2_500

const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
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

/**
 * Renders the upload thumb before the run starts, so the short hold only has to
 * cover the card. The card retries the thumb, so a failed warm is not fatal.
 */
async function warmSourceThumb(server, upload) {
  const response = await fetch(`${server.baseUrl}/api/thumbs/uploads/${upload.id}?w=640`, {
    headers: { cookie: `upai_session=${server.token}` },
  })

  await response.arrayBuffer()

  if (!response.ok) {
    console.warn(`[e2e] warm thumb ${upload.id} answered ${String(response.status)}`)
  }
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

async function pickTool(driver, tool) {
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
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

async function waitForNewItem(server, route, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api(route)
    const items = Array.isArray(page.items) ? page.items : []
    const created = items.find((item) => {
      return !before.has(item.id)
    })

    if (created !== undefined) {
      return created
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No new item on ${route}`)
}

async function waitForSourceThumb(driver, runId) {
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(`[data-tool-placeholder="${runId}"]`)})
      const image = node === null ? null : node.querySelector('img')
      return image !== null && image.complete && image.naturalWidth > 0
    })()`,
    15_000,
    'the placeholder source thumb',
  )
}

async function captureDpr2(driver, width, height, name) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(name)}`)
}

async function startPlaceholderRun(context, params) {
  const { driver, server } = context
  const { route } = params
  const before = await idsOf(server, route)

  await clickVisible(driver, '[data-tool-bar-primary]')

  const runId = await driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-tool-placeholder]')
      return node === null ? null : node.getAttribute('data-tool-placeholder')
    })()`,
    15_000,
    'the placeholder card at queue time',
  )

  return { before, runId }
}

async function rowMediaMetrics(driver, recordId) {
  return driver.evaluate(`(() => {
    const row = document.querySelector('[data-demo-record="${recordId}"]')
    const media = row === null ? null : row.querySelector('[data-row-media]')
    if (row === null || media === null) return null
    const mediaRect = media.getBoundingClientRect()
    return { width: mediaRect.width, height: row.getBoundingClientRect().height }
  })()`)
}

async function placeholderCase(context, params) {
  const { driver, server, width, height } = context
  const { tab, panel, tool, toolMode, route, fixture, kind, label, layouts, expectedTab } = params
  const upload = await uploadFile({ server, ...fixture })
  const createdIds = []
  const thumbWarmed = warmSourceThumb(server, upload).catch((error) => {
    console.warn(`[e2e] warm thumb failed: ${String(error)}`)
  })

  try {
    // The reset already loaded the app on this origin, so a second openApp load is dropped.
    await gotoTab(driver, tab)
    await openToolPicker(driver, panel)
    await pickTool(driver, tool)
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(toolMode)})`,
      WAIT_MS,
      'the tool mode',
    )

    await clickVisible(driver, `${toolMode} [data-tool-bar-input]`)
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await thumbWarmed

    for (const layout of layouts) {
      await setView(driver, layout)

      const { before, runId } = await startPlaceholderRun(context, params)
      const record = await server.api(`/api/tools/${runId}`)

      assert(record.status !== 'completed', 'the run completed before the card was checked')
      assert(
        typeof record.progress !== 'number' || record.progress < 10,
        `the run progress is already ${String(record.progress)}`,
      )

      const info = await driver.evaluate(`(() => {
        const node = document.querySelector(${JSON.stringify(`[data-tool-placeholder="${runId}"]`)})
        const pill = node === null ? null : node.querySelector('[data-status-pill]')
        const image = node === null ? null : node.querySelector('img')
        return {
          label: pill === null ? '' : pill.innerText,
          src: image === null ? '' : (image.getAttribute('src') ?? ''),
          count: window.__e2e.all('[data-tool-placeholder]').length,
        }
      })()`)

      assert(info.count === 1, `the ${layout} feed shows ${String(info.count)} placeholder cards`)
      assert(info.label.includes(label), `the ${layout} card label is ${info.label}`)
      assert(!info.label.includes(upload.originalName), 'the card shows the upload name')
      assert(info.src.includes('/api/thumbs/uploads/'), `the card thumb is ${info.src}`)

      // The upload thumb is rendered on demand, so the poster lands after the card.
      await waitForSourceThumb(driver, runId)

      const placeholderMetrics = layout === 'List' ? await rowMediaMetrics(driver, runId) : null

      await captureDpr2(driver, width, height, `tool-placeholder-${kind}-${layout.toLowerCase()}`)

      const created = await waitForNewItem(server, route, before)

      createdIds.push(created.id)

      assert(created.id === runId, `the new item id ${created.id} differs from the run ${runId}`)

      if (!isNil(expectedTab)) {
        assert(
          created.input?.tab === expectedTab,
          `the ${kind} record is in the ${String(created.input?.tab)} tab, not ${expectedTab}`,
        )
      }

      await driver.waitFor(
        `(() => {
          const tiles = window.__e2e.all('[data-demo-record="${created.id}"]')
          return tiles.length === 1 && !window.__e2e.exists('[data-tool-placeholder="${runId}"]')
        })()`,
        WAIT_MS,
        `one completed card without the placeholder in ${layout}`,
      )

      if (placeholderMetrics !== null) {
        const recordMetrics = await rowMediaMetrics(driver, created.id)

        assert(recordMetrics !== null, `the completed ${layout} row has no media column`)
        assert(
          Math.abs(recordMetrics.width - placeholderMetrics.width) < 1,
          `the ${layout} placeholder media is ${String(placeholderMetrics.width)} wide, the row is ${String(recordMetrics.width)}`,
        )
        // The finished tool card adds its version strip and actions, so the row may grow.
        assert(
          recordMetrics.height >= placeholderMetrics.height - 1,
          `the ${layout} placeholder row is ${String(placeholderMetrics.height)} tall, the finished row is ${String(recordMetrics.height)}`,
        )
      }

      console.log(`${kind} ${layout} placeholder: card at queue time, one item after the run`)
    }
  } finally {
    for (const id of createdIds) {
      await server.api(`${route.replace(/\?.*$/, '')}/${id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }
  }
}

async function failPlaceholderCase(context, params) {
  const { driver, server, width, height } = context
  const { tab, panel, tool, toolMode, fixture, kind, view } = params
  const upload = await uploadFile({ server, ...fixture })
  const runIds = []

  try {
    await openApp(context)
    await gotoTab(driver, tab)
    await setView(driver, view)
    await openToolPicker(driver, panel)
    await pickTool(driver, tool)
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(toolMode)})`,
      WAIT_MS,
      'the tool mode',
    )

    await clickVisible(driver, `${toolMode} [data-tool-bar-input]`)
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)

    const { runId } = await startPlaceholderRun(context, params)
    runIds.push(runId)

    await driver.waitFor(
      `(() => {
        const node = document.querySelector(${JSON.stringify(`[data-tool-placeholder="${runId}"]`)})
        if (node === null) return false
        return [...node.querySelectorAll('button')].some((button) => button.innerText.trim() === 'Retry')
      })()`,
      WAIT_MS,
      'the failed card with a retry',
    )

    await captureDpr2(driver, width, height, `tool-placeholder-${kind}-failed`)

    await clickVisible(driver, `[data-tool-placeholder="${runId}"] button`)

    // Builtin retry is free, so it skips the paid confirm and starts at once.
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the builtin retry to skip the paid confirm',
    )

    const nextId = await driver.waitFor(
      `(() => {
        const node = document.querySelector('[data-tool-placeholder]')
        if (node === null) return null
        const id = node.getAttribute('data-tool-placeholder')
        return id === null || id === ${JSON.stringify(runId)} ? null : id
      })()`,
      WAIT_MS,
      'the retried run card',
    )

    runIds.push(nextId)
    console.log(`${kind} failed placeholder: retry starts a new card`)
  } finally {
    for (const id of runIds) {
      await server.api(`/api/tools/${id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }
  }
}

async function imagePlaceholderCase(context) {
  await placeholderCase(context, {
    tab: 'Image',
    panel: '[data-image-prompt-bar]',
    tool: 'upscale',
    toolMode: '[data-image-prompt-bar][data-tool-mode="upscale"]',
    route: '/api/images?limit=100',
    label: 'Upscale',
    kind: 'image',
    layouts: ['Grid', 'Masonry'],
    fixture: { name: 'r30-placeholder.png', type: 'image/png', bytes: IMAGE },
  })
}

async function videoPlaceholderCase(context) {
  await placeholderCase(context, {
    tab: 'Video',
    panel: '[data-generator-panel]',
    tool: 'upscale',
    toolMode: '[data-video-tool-mode]',
    route: '/api/generations?limit=100',
    label: 'Upscale',
    kind: 'video',
    layouts: ['List', 'Grid', 'Masonry'],
    expectedTab: 'frames',
    fixture: { name: 'r30-placeholder.mp4', type: 'video/mp4', bytes: VIDEO },
  })
}

async function imageFailPlaceholderCase(context) {
  await failPlaceholderCase(context, {
    tab: 'Image',
    panel: '[data-image-prompt-bar]',
    tool: 'upscale',
    toolMode: '[data-image-prompt-bar][data-tool-mode="upscale"]',
    route: '/api/images?limit=100',
    kind: 'image',
    view: 'Grid',
    fixture: { name: 'r30-placeholder-fail.png', type: 'image/png', bytes: IMAGE },
  })
}

async function videoFailPlaceholderCase(context) {
  await failPlaceholderCase(context, {
    tab: 'Video',
    panel: '[data-generator-panel]',
    tool: 'upscale',
    toolMode: '[data-video-tool-mode]',
    route: '/api/generations?limit=100',
    kind: 'video',
    view: 'List',
    fixture: { name: 'r30-placeholder-fail.mp4', type: 'video/mp4', bytes: VIDEO },
  })
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/workspace/**',
  'src/lib/feed/**',
]

export const toolPlaceholderCases = [
  {
    name: 'tools/placeholder-image',
    run: imagePlaceholderCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: String(HOLD_MS) },
  },
  {
    name: 'tools/placeholder-video',
    run: videoPlaceholderCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: String(HOLD_MS) },
  },
  {
    name: 'tools/placeholder-fail-image',
    run: imageFailPlaceholderCase,
    serverEnv: { E2E_TOOL_FAIL: '1' },
  },
  {
    name: 'tools/placeholder-fail-video',
    run: videoFailPlaceholderCase,
    serverEnv: { E2E_TOOL_FAIL: '1' },
  },
]
