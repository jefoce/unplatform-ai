import { gotoTab, openApp, pickerTab, waitPicker } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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

async function waitTool(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The warm up run is ${record.status}: ${String(record.error ?? 'no error')}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error('The warm up run timed out')
}

async function appendVersions(params) {
  const { server, source, role, tool, inputs, count } = params

  for (let index = 0; index < count; index += 1) {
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

    await waitTool(server, record.id)
  }
}

async function waitStack(server, route, recordId, count) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
      return null
    })

    if (Array.isArray(stack?.versions) && stack.versions.length >= count) {
      return stack
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No stack with ${String(count)} versions on ${recordId}`)
}

async function itemIds(server, route) {
  const page = await server.api(route)

  return new Set((page.items ?? []).map((item) => item.id))
}

function findNewItem(before, after) {
  return [...after].find((id) => {
    return !before.has(id)
  })
}

async function pickUpload(driver, slotSelector, name) {
  await clickVisible(driver, slotSelector)
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await driver.waitFor(
    `window.__e2e.all('[aria-label]').some((node) => node.getAttribute('aria-label') === ${JSON.stringify(name)})`,
    WAIT_MS,
    `the ${name} upload`,
  )
  await driver.clickLabel(name)
  await driver.waitFor(
    `document.querySelector('[data-tool-bar-input-title]') !== null`,
    WAIT_MS,
    'the picked input title',
  )
}

async function enterTool(driver, panel, tool) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function runAndAssert(params) {
  const { driver, server, route, recordId, v4, before, panel } = params

  await driver.waitFor(
    `document.querySelector(${JSON.stringify(`${panel} [data-tool-bar-primary]`)})?.disabled === false`,
    WAIT_MS,
    'the tool run button',
  )
  await clickVisible(driver, `${panel} [data-tool-bar-primary]`)

  let stack

  try {
    stack = await waitStack(server, route, recordId, 5)
  } catch (error) {
    const tools = await server.api('/api/tools').catch(() => [])
    const runs = tools
      .filter((tool) => {
        return tool.source?.recordId === recordId
      })
      .map((tool) => {
        return `${tool.role} ${tool.status}`
      })
    const message = error instanceof Error ? error.message : String(error)

    throw new Error(`${message}. Runs: ${runs.join(', ') || 'none'}`)
  }

  const created = stack.versions[4]

  assert(created.parentId === v4, `the new version descends from ${String(created.parentId)}`)
  const after = await itemIds(server, route)

  const newItem = findNewItem(before, after)

  assert(newItem === undefined, `the linked upload created a new item: ${String(newItem)}`)

  return created
}

async function imageCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e linked image ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  await appendVersions({
    server,
    source,
    role: 'remove_background',
    tool: 'remove_background',
    inputs: { edge: 'soft' },
    count: 3,
  })

  const stack = await waitStack(server, '/api/images', record.id, 4)
  const v4 = stack.versions[3].id
  const upload = await server.api(`/api/images/${record.id}/outputs/${String(v4)}/frame`, {
    method: 'POST',
    body: JSON.stringify({ versionId: v4 }),
  })
  const before = await itemIds(server, '/api/images?limit=100')

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar]')`,
    WAIT_MS,
    'the image prompt bar',
  )
  await enterTool(driver, '[data-image-prompt-bar]', 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )

  await pickUpload(driver, '[data-image-prompt-bar] [data-tool-bar-input]', upload.originalName)
  await driver.waitFor(
    `window.__e2e.all('[data-image-prompt-bar] [aria-label^="Version "]').length > 0`,
    WAIT_MS,
    'the V4 badge',
  )

  await runAndAssert({
    driver,
    server,
    route: '/api/images',
    recordId: record.id,
    v4,
    before,
    panel: '[data-image-prompt-bar]',
  })

  await driver.captureScreenshot('pass12-linked-upload-image')
}

async function videoCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e linked video ${String(Date.now())}`, {
    resolution: '480p',
  })
  const source = { recordKind: 'video', recordId: record.id }

  await appendVersions({
    server,
    source,
    role: 'remove_background_video',
    tool: 'remove_background',
    inputs: { edge: 'soft' },
    count: 3,
  })

  const stack = await waitStack(server, '/api/generations', record.id, 4)
  const v4 = stack.versions[3].id
  const upload = await server.api('/api/uploads/link', {
    method: 'POST',
    body: JSON.stringify({ generationId: record.id, versionId: v4 }),
  })
  const before = await itemIds(server, '/api/generations?limit=100')

  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel]')`,
    WAIT_MS,
    'the generator panel',
  )
  await enterTool(driver, '[data-generator-panel]', 'remove_background')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool mode',
  )

  await pickUpload(driver, '[data-video-tool-mode] [data-tool-bar-input]', upload.originalName)
  await driver.waitFor(
    `window.__e2e.all('[data-video-tool-mode] [aria-label^="Version "]').length > 0`,
    WAIT_MS,
    'the V4 badge',
  )

  await runAndAssert({
    driver,
    server,
    route: '/api/generations',
    recordId: record.id,
    v4,
    before,
    panel: '[data-video-tool-mode]',
  })

  await driver.captureScreenshot('pass12-linked-upload-video')
}

async function linkedUploadCase(context) {
  await imageCase(context)
  await videoCase(context)
}

export const widths = [1440]

export const globs = [
  'src/features/image-generator/tool-input-picker.ts',
  'src/features/image-generator/tool-mode-store.ts',
  'src/features/generator/generate/tool-bar-body.ts',
]

export const linkedUploadCases = [
  {
    name: 'tool/linked-upload-version',
    run: linkedUploadCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
