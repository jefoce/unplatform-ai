import fs from 'node:fs/promises'

import { gotoTab, openApp, pickerTab, setView, waitForLabel, waitPicker } from '../lib/dom.mjs'

const WAIT_MS = 60_000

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

async function captureDpr2(driver, width, height, name) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(name)}`)
}

async function startRun(driver, panel, tool, toolMode) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(toolMode)})`, WAIT_MS, 'the tool mode')
  await clickVisible(driver, `${toolMode} [data-tool-bar-input]`)
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await waitForLabel(driver, 'r31-parity.mp4', WAIT_MS)
  await driver.clickLabel('r31-parity.mp4')
  await clickVisible(driver, '[data-tool-bar-primary]')

  return driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-tool-placeholder]')
      return node === null ? null : node.getAttribute('data-tool-placeholder')
    })()`,
    15_000,
    'the placeholder card',
  )
}

function placeholderShape(runId) {
  return `(() => {
    const node = document.querySelector('[data-demo-record="${runId}"], [data-tool-placeholder="${runId}"]')
    if (node === null) return null
    const panel = node.querySelector('[data-details-panel]')
    const prompt = [...node.querySelectorAll('*')].some((entry) => entry.textContent === 'Prompt')
    return {
      hasMedia: node.querySelector('[data-row-media], img') !== null,
      hasPanel: panel !== null,
      hasToolDetails: panel === null ? false : panel.querySelector('[data-tool-details]') !== null,
      settings: panel === null ? 0 : panel.querySelectorAll('[data-tool-setting]').length,
      hasPrompt: prompt,
    }
  })()`
}

async function videoCase(context, view) {
  const { driver, server, width, height } = context
  const upload = await uploadFile({
    server,
    name: 'r31-parity.mp4',
    type: 'video/mp4',
    bytes: VIDEO,
  })

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, view)

  const runId = await startRun(
    driver,
    '[data-generator-panel]',
    'upscale',
    '[data-video-tool-mode]',
  )

  const running = await driver.evaluate(placeholderShape(runId))
  assert(running !== null, `the ${view} placeholder card is missing`)
  assert(running.hasMedia, `the ${view} placeholder has no media`)
  assert(!running.hasPrompt, `the ${view} placeholder shows a Prompt block`)

  if (view === 'List') {
    assert(running.hasPanel, 'the List placeholder has no details panel')
    assert(running.hasToolDetails, 'the List placeholder has no tool details')
    assert(running.settings > 0, 'the List placeholder has no tool settings badges')
  }

  await captureDpr2(driver, width, height, `tool-card-parity-${view.toLowerCase()}-running`)

  await driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-demo-record="${runId}"]')
      return node !== null && node.querySelector('[data-tool-placeholder]') === null
    })()`,
    WAIT_MS,
    'the finished tool card',
  )

  const finished = await driver.evaluate(placeholderShape(runId))
  assert(finished !== null, `the ${view} finished card is missing`)
  assert(!finished.hasPrompt, `the ${view} finished card shows a Prompt block`)

  if (view === 'List') {
    assert(finished.hasPanel, 'the finished List card has no details panel')
    assert(finished.hasToolDetails, 'the finished List card has no tool details')
    assert(finished.settings > 0, 'the finished List card has no tool settings badges')
  }

  await captureDpr2(driver, width, height, `tool-card-parity-${view.toLowerCase()}-finished`)

  await server.api(`/api/generations/${runId}`, { method: 'DELETE' }).catch(() => {
    return null
  })

  return upload
}

async function runViews(context, views) {
  for (const view of views) {
    await videoCase(context, view)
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

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
  await clickVisible(driver, '[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )
  await clickVisible(
    driver,
    '[data-image-prompt-bar][data-tool-mode="upscale"] [data-tool-bar-input]',
  )
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await waitForLabel(driver, upload.originalName, WAIT_MS)
  await driver.clickLabel(upload.originalName)
  await clickVisible(driver, '[data-tool-bar-primary]')

  const runId = await driver.waitFor(
    `(() => {
      const node = document.querySelector('[data-tool-placeholder]')
      return node === null ? null : node.getAttribute('data-tool-placeholder')
    })()`,
    15_000,
    'the image placeholder card',
  )

  const shape = await driver.evaluate(placeholderShape(runId))
  assert(shape !== null, 'the image placeholder card is missing')
  assert(!shape.hasPrompt, 'the image placeholder shows a Prompt block')

  await captureDpr2(driver, width, height, 'tool-card-parity-image-grid')

  await server.api(`/api/images/${runId}`, { method: 'DELETE' }).catch(() => {
    return null
  })
}

async function listCase(context) {
  await runViews(context, ['List'])
}

async function gridCase(context) {
  await runViews(context, ['Grid'])
}

async function masonryCase(context) {
  await runViews(context, ['Masonry'])
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/history/**', 'src/lib/feed/**']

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
