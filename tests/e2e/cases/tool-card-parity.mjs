import fs from 'node:fs/promises'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const RECORD_ROUTE = { image: 'images', video: 'generations' }

const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))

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

async function clickVisible(driver, selector) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible ${selector}`)
  }
}

async function selectFastModel(driver) {
  await clickVisible(driver, '[aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-option]')`,
    WAIT_MS,
    'the tool model options',
  )

  const clicked = await driver.evaluate(`(() => {
    const option = [...document.querySelectorAll('[data-model-option]')].find((node) => {
      return node.textContent.trim().startsWith('Fast')
    })
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Fast tool model option')
  }
}

async function captureDpr2(driver, width, height, name) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(width)}`)}`)
}

async function waitForRunId(driver, message) {
  return driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-tool-placeholder]')
      return node === null ? null : node.getAttribute('data-tool-placeholder')
    })()`,
    15_000,
    message,
  )
}

function cardShape(runId) {
  return `(() => {
    const node = document.querySelector('[data-demo-record="${runId}"], [data-tool-placeholder="${runId}"]')
    if (node === null) return null
    const panel = node.querySelector('[data-details-panel]')
    const details = panel === null ? null : panel.querySelector('[data-tool-details]')
    const text = panel === null ? '' : panel.textContent
    return {
      hasMedia: node.querySelector('[data-row-media], img') !== null,
      hasPanel: panel !== null,
      hasToolDetails: details !== null,
      settings: panel === null ? 0 : panel.querySelectorAll('[data-tool-setting]').length,
      engineLine: details === null ? null : (details.querySelector('p')?.textContent ?? null),
      firstBadge: panel === null ? null : (panel.querySelector('[data-tool-setting]')?.textContent ?? null),
      hasPrompt: node.querySelector('[data-details-prompt], [data-details-prompt-box], [aria-label="Copy prompt"]') !== null,
      hasCost: text.includes('$0.00'),
      hasSource: text.includes('from '),
      hasDate: /\\d{4}, \\d{2}:\\d{2}/.test(text),
    }
  })()`
}

function modalPanelShape() {
  return `(() => {
    const panel = document.querySelector('[role="dialog"] [data-details-panel]')
    if (panel === null) return null
    const details = panel.querySelector('[data-tool-details]')
    const text = panel.textContent
    return {
      hasPanel: true,
      hasToolDetails: details !== null,
      settings: panel.querySelectorAll('[data-tool-setting]').length,
      engineLine: details === null ? null : (details.querySelector('p')?.textContent ?? null),
      firstBadge: panel.querySelector('[data-tool-setting]')?.textContent ?? null,
      hasPrompt: panel.querySelector('[data-details-prompt], [data-details-prompt-box], [aria-label="Copy prompt"]') !== null,
      hasCost: text.includes('$0.00'),
      hasSource: text.includes('from '),
      hasDate: /\\d{4}, \\d{2}:\\d{2}/.test(text),
    }
  })()`
}

function assertToolPanel(shape, label) {
  assert(shape !== null, `${label} is missing`)
  assert(shape.hasPanel, `${label} has no details panel`)
  assert(shape.hasToolDetails, `${label} has no tool details`)
  assert(shape.settings > 0, `${label} has no tool settings badges`)
  assert(
    shape.engineLine === 'Local · Fast',
    `${label} engine line is ${String(shape.engineLine)}, expected Local · Fast`,
  )
  assert(
    shape.firstBadge === 'Fast',
    `${label} first badge is ${String(shape.firstBadge)}, expected Fast`,
  )
  assert(!shape.hasPrompt, `${label} shows a Prompt block`)
  assert(shape.hasCost, `${label} has no $0.00 price chip`)
  assert(shape.hasSource, `${label} has no source line`)
  assert(shape.hasDate, `${label} has no date`)
}

async function waitForFinish(driver, runId, message) {
  await driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-demo-record="${runId}"]')
      return node !== null && node.querySelector('[data-tool-placeholder]') === null
    })()`,
    WAIT_MS,
    message,
  )
}

async function cleanupRun(server, kind, runId, upload) {
  await server.api(`/api/tools/${runId}`, { method: 'DELETE' }).catch(() => {
    return null
  })
  await server.api(`/api/${RECORD_ROUTE[kind]}/${runId}`, { method: 'DELETE' }).catch(() => {
    return null
  })
  await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => {
    return null
  })
}

async function videoCase(context, view) {
  const { driver, server, width, height } = context
  const upload = await uploadFile({
    server,
    name: 'r31-parity.mp4',
    type: 'video/mp4',
    bytes: VIDEO,
  })
  const seeded = await seedVideo(server, `e2e parity ${String(Date.now())}`, {
    resolution: '480p',
  })
  let runId = null

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, view)

    await clickVisible(driver, '[data-generator-panel] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row]')`,
      WAIT_MS,
      'the Tools group',
    )
    await clickVisible(driver, '[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool mode',
    )
    await selectFastModel(driver)
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await clickVisible(driver, '[data-tool-bar-primary]')

    runId = await waitForRunId(driver, 'the video placeholder card')

    const running = await driver.evaluate(cardShape(runId))
    assert(running !== null, `the ${view} running card is missing`)
    assert(running.hasMedia, `the ${view} running card has no media`)
    assert(!running.hasPrompt, `the ${view} running card shows a Prompt block`)

    if (view === 'List') {
      assertToolPanel(running, `the List running tool card`)
    }

    await captureDpr2(driver, width, height, `tool-card-parity-${view.toLowerCase()}-running`)

    await waitForFinish(driver, runId, `the ${view} finished tool card`)

    const finished = await driver.evaluate(cardShape(runId))
    assert(finished !== null, `the ${view} finished card is missing`)
    assert(!finished.hasPrompt, `the ${view} finished card shows a Prompt block`)

    if (view === 'List') {
      assertToolPanel(finished, `the List finished tool card`)
    }

    await captureDpr2(driver, width, height, `tool-card-parity-${view.toLowerCase()}-finished`)
  } finally {
    if (runId !== null) {
      await cleanupRun(server, 'video', runId, upload)
    } else {
      await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }

    await server.api(`/api/generations/${seeded.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

async function imageCase(context) {
  const { driver, server, width, height } = context
  const upload = await uploadFile({
    server,
    name: 'r31-parity.png',
    type: 'image/png',
    bytes: IMAGE,
  })
  const seeded = await seedImage(server, `e2e parity ${String(Date.now())}`, {
    aspectRatio: '16:9',
  })
  let runId = null

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row]')`,
      WAIT_MS,
      'the Tools group',
    )
    await clickVisible(driver, '[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool mode',
    )
    await selectFastModel(driver)
    await clickVisible(
      driver,
      '[data-image-prompt-bar][data-tool-mode="upscale"] [data-tool-bar-input]',
    )
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await clickVisible(driver, '[data-tool-bar-primary]')

    runId = await waitForRunId(driver, 'the image placeholder card')

    const running = await driver.evaluate(cardShape(runId))
    assert(running !== null, 'the image running card is missing')
    assert(running.hasMedia, 'the image running card has no media')
    assert(!running.hasPrompt, 'the image running card shows a Prompt block')

    await captureDpr2(driver, width, height, 'tool-card-parity-image-running')

    await waitForFinish(driver, runId, 'the finished image tool card')

    const finished = await driver.evaluate(cardShape(runId))
    assert(finished !== null, 'the finished image card is missing')
    assert(!finished.hasPrompt, 'the finished image card shows a Prompt block')

    await captureDpr2(driver, width, height, 'tool-card-parity-image-finished')

    await driver.evaluate(`document.querySelector('[data-demo-record="${runId}"]')?.click()`)

    const panel = await driver.waitFor(modalPanelShape(), WAIT_MS, 'the image tool details modal')
    assertToolPanel(panel, 'the image tool modal panel')

    await captureDpr2(driver, width, height, 'tool-card-parity-image-panel')
  } finally {
    if (runId !== null) {
      await cleanupRun(server, 'image', runId, upload)
    } else {
      await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }

    await server.api(`/api/images/${seeded.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

async function listCase(context) {
  await videoCase(context, 'List')
}

async function gridCase(context) {
  await videoCase(context, 'Grid')
}

async function masonryCase(context) {
  await videoCase(context, 'Masonry')
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/workspace/**',
  'src/core/tools/**',
  'src/lib/feed/**',
]

export const toolCardParityCases = [
  {
    name: 'tools/card-parity-list',
    run: listCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '6000' },
  },
  {
    name: 'tools/card-parity-grid',
    run: gridCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '6000' },
  },
  {
    name: 'tools/card-parity-masonry',
    run: masonryCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '6000' },
  },
  {
    name: 'tools/card-parity-image',
    run: imageCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '6000' },
  },
]
