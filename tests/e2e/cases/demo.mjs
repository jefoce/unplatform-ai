import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { TEMP_BASE } from '../lib/cdp.mjs'
import { clickGenerate, gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

const WIDTHS = [1440, 2560]
const TIMEOUT_MS = 60_000

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
const POLL_MS = 250

const REPO_ROOT = process.cwd()
const GENERATED_PROMPT = 'round10 fixture image'
const SHORT_PROMPT = 'round10 short fixture image'
const SHORT_REASON = 'The provider returned 1 of 3 images'
const SHORT_PRESET = 'gpt-image-2'
const COMFY_PROMPT = 'round10 comfyui image'
const COMFY_PRESET = 'custom.demo-comfy.sdxl-image'
const COMFY_FIXTURE_NAME = 'comfy.png'
const UPLOAD_ID = '7a1c5b3e-9f2d-4a6b-8c1d-2e3f4a5b6c7d'
const DEMO_TOKEN = 'a'.repeat(64)

const ROOTS = new Map()

for (const width of WIDTHS) {
  ROOTS.set(width, await buildRoot(width))
}

function rootFor(width) {
  const root = ROOTS.get(width)

  if (root === undefined) {
    throw new Error(`No demo fixture root for ${String(width)}`)
  }

  return root
}

async function buildRoot(width) {
  const dir = await fs.mkdtemp(path.join(TEMP_BASE, `round10-demo-${String(width)}-`))
  const root = {
    storageRoot: path.join(dir, 'storage'),
    fixturesDir: path.join(dir, 'storage', 'fixtures'),
    fixturesFile: path.join(dir, 'fixtures.json'),
  }

  await buildFixtures(root)

  return root
}

async function buildFixtures(root) {
  await fs.mkdir(root.fixturesDir, { recursive: true })

  await copyFixture(root, 'tests/fixtures/matting/subject-320.png', 'generated.png')
  await copyFixture(root, 'tests/fixtures/matting/subject-1024.png', 'upscaled.png')
  await copyFixture(root, 'tests/fixtures/mask-guide/source.png', COMFY_FIXTURE_NAME)
  await copyFixture(root, 'tests/fixtures/matting/subject-320.png', 'upload-source.png')
  await seedUpload(root)

  const fixtures = {
    version: 1,
    settings: { secrets: {} },
    generations: [
      {
        kind: 'image',
        match: { presetId: 'gemini-3.1-flash-image', prompt: GENERATED_PROMPT },
        output: { images: ['fixtures/generated.png'] },
        timeline: { pendingMs: 0, runningMs: 0 },
      },
      {
        kind: 'image',
        match: { presetId: SHORT_PRESET, prompt: SHORT_PROMPT },
        output: { images: ['fixtures/generated.png'] },
        timeline: { pendingMs: 0, runningMs: 0 },
      },
    ],
    tools: [
      {
        tool: 'upscale',
        kind: 'image',
        source: { uploadId: UPLOAD_ID },
        options: { scale: 2 },
        output: 'fixtures/upscaled.png',
        runningMs: 0,
      },
    ],
    customEndpoint: {
      badge: 'DEMO',
      title: 'ComfyUI Demo',
      models: [{ kind: 'image', presetId: 'sdxl-image', title: 'SDXL Demo' }],
      runs: [
        {
          match: { presetId: 'sdxl-image', prompt: COMFY_PROMPT },
          output: { images: ['fixtures/comfy.png'] },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ],
    },
    uploads: [
      {
        id: UPLOAD_ID,
        kind: 'image',
        file: 'fixtures/upload-source.png',
        originalName: 'round10-source.png',
      },
    ],
  }

  await fs.writeFile(root.fixturesFile, `${JSON.stringify(fixtures, null, 2)}\n`, { mode: 0o600 })
}

async function seedUpload(root) {
  const source = path.join(root.fixturesDir, 'upload-source.png')
  const bytes = await fs.readFile(source)
  const uploadDir = path.join(root.storageRoot, 'uploads')
  const ext = '.png'

  await fs.mkdir(uploadDir, { recursive: true })
  await fs.copyFile(source, path.join(uploadDir, `${UPLOAD_ID}${ext}`))
  await fs.writeFile(
    path.join(uploadDir, `${UPLOAD_ID}.json`),
    `${JSON.stringify(
      {
        id: UPLOAD_ID,
        source: 'file',
        kind: 'image',
        mime: 'image/png',
        ext,
        originalName: 'round10-source.png',
        sizeBytes: bytes.length,
        sha256: hashBytes(bytes),
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    { mode: 0o600 },
  )
}

async function copyFixture(root, source, name) {
  await fs.copyFile(path.join(REPO_ROOT, source), path.join(root.fixturesDir, name))
}

function hashBytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

async function hashFile(file) {
  return hashBytes(await fs.readFile(file))
}

function expectHash(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label} hash ${actual} does not match the fixture ${expected}`)
  }
}

function expectNoKeychain(server) {
  const logs = server.logs.join('')

  if (/keychain/i.test(logs)) {
    throw new Error(`The demo server touched the keychain:\n${logs}`)
  }

  return fs.access(path.join(server.storageRoot, 'secrets.json')).then(
    () => {
      throw new Error('The demo server wrote a secrets file')
    },
    () => undefined,
  )
}

async function waitFor(predicate, label) {
  const deadline = Date.now() + TIMEOUT_MS

  while (Date.now() < deadline) {
    const result = await predicate()

    if (result !== undefined && result !== null && result !== false) {
      return result
    }

    await new Promise((resolve) => {
      setTimeout(resolve, POLL_MS)
    })
  }

  throw new Error(`Timed out waiting for ${label}`)
}

function imageBody(prompt, presetId) {
  return {
    presetId,
    prompt,
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

async function runFixtureGenerate(context) {
  const { server, width } = context
  const root = rootFor(width)
  const created = await server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify(imageBody(GENERATED_PROMPT, 'gemini-3.1-flash-image')),
  })

  const record = await waitFor(async () => {
    const result = await server.api(`/api/images?ids=${created.id}`)
    const [item] = result.items

    if (item?.status !== 'completed' || item.outputs.length === 0) {
      return null
    }

    return item
  }, 'the fixture image')

  const output = record.outputs[0]
  const actual = await hashFile(path.join(root.storageRoot, 'images', output.file))
  const expected = await hashFile(path.join(root.fixturesDir, 'generated.png'))

  expectHash(actual, expected, 'generated image')
  await expectNoKeychain(server)
}

async function runShortFixture(context) {
  const { server, width } = context
  const root = rootFor(width)
  const created = await server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify({
      ...imageBody(SHORT_PROMPT, SHORT_PRESET),
      count: 3,
      resolution: null,
      quality: 'auto',
    }),
  })

  const record = await waitFor(async () => {
    const result = await server.api(`/api/images?ids=${created.id}`)
    const [item] = result.items

    if (item?.status === 'saving' || item?.status === 'submitting') {
      return null
    }

    return item
  }, 'the short fixture record')

  if (record.status !== 'partial') {
    throw new Error(`Expected a partial record, got ${String(record.status)}`)
  }

  const saved = record.outputs.filter((output) => {
    return output.status === 'saved'
  })
  const failed = record.outputs.filter((output) => {
    return output.status === 'failed'
  })

  if (record.outputs.length !== 3 || saved.length !== 1 || failed.length !== 2) {
    throw new Error(
      `Expected 1 saved and 2 failed of 3, got ${String(saved.length)} saved and ${String(failed.length)} failed`,
    )
  }

  for (const output of failed) {
    if (output.error !== SHORT_REASON) {
      throw new Error(`Unexpected failed reason: ${String(output.error)}`)
    }
  }

  const actual = await hashFile(path.join(root.storageRoot, 'images', saved[0].file))
  const expected = await hashFile(path.join(root.fixturesDir, 'generated.png'))

  expectHash(actual, expected, 'short fixture image')
  await expectNoKeychain(server)
}

async function runToolFixture(context) {
  const { server, width } = context
  const root = rootFor(width)
  const created = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'upscale',
      engine: 'builtin',
      source: { uploadId: UPLOAD_ID },
      fromVersionId: null,
      destination: 'new-item',
      inputs: { scale: 2 },
    }),
  })

  const record = await waitFor(async () => {
    const tools = await server.api('/api/tools')
    const item = tools.find((tool) => {
      return tool.id === created.id
    })

    if (item?.status !== 'completed' || item.outputs.length === 0) {
      return null
    }

    return item
  }, 'the fixture tool run')

  const actual = await hashFile(record.outputs[0].file)
  const expected = await hashFile(path.join(root.fixturesDir, 'upscaled.png'))

  expectHash(actual, expected, 'upscaled image')
  await expectNoKeychain(server)
}

function recordIds(driver) {
  return driver.evaluate(
    `window.__e2e.all('main[data-landmark="studio-main"]:not([hidden]) [data-demo-record]').map((node) => node.getAttribute('data-demo-record'))`,
  )
}

/**
 * Collects browser console errors and HTTP 404 responses for one demo flow.
 * The CSP eval log comes from this driver's own CDP evaluate, not the app.
 */
function captureProblems(driver) {
  const consoleErrors = []
  const notFound = []

  const offConsole = driver.on('Runtime.consoleAPICalled', (params) => {
    if (params.type !== 'error') {
      return
    }

    const text = (params.args ?? [])
      .map((arg) => {
        return arg.value ?? arg.description ?? ''
      })
      .join(' ')

    if (text.includes('[unplatform-ai] CSP violation') && text.includes('eval')) {
      return
    }

    consoleErrors.push(text)
  })

  const offException = driver.on('Runtime.exceptionThrown', (params) => {
    const details = params.exceptionDetails ?? {}
    const text = details.exception?.description ?? details.text ?? 'Uncaught exception'

    consoleErrors.push(text)
  })

  const offResponse = driver.on('Network.responseReceived', (params) => {
    if (params.response?.status === 404) {
      notFound.push(params.response.url)
    }
  })

  return () => {
    offConsole()
    offException()
    offResponse()

    return { consoleErrors, notFound }
  }
}

async function runComfyRow(context) {
  const { driver, server, width } = context
  const root = rootFor(width)
  const stopCapture = captureProblems(driver)

  await openApp(context)
  await gotoTab(driver, 'Image')

  await driver.evaluate(
    `window.__e2e.all('main[data-landmark="studio-main"]:not([hidden]) [data-demo-model-trigger="image"]')[0]?.click()`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model="${COMFY_PRESET}"]')`,
    15_000,
    'the ComfyUI picker row',
  )

  const comfyRows = await driver.evaluate(
    `window.__e2e.all('[data-demo-model="${COMFY_PRESET}"]').length`,
  )

  if (comfyRows !== 1) {
    throw new Error(`Expected one ComfyUI row, found ${String(comfyRows)}`)
  }

  await driver.evaluate(
    `window.__e2e.all('[data-demo-model="${COMFY_PRESET}"]')[0]?.scrollIntoView({ block: 'center' })`,
  )
  await sleep(200)
  await driver.captureScreenshot('round10-demo-picker')

  await driver.evaluate(`window.__e2e.all('[data-demo-model="${COMFY_PRESET}"]')[0]?.click()`)
  await setPrompt(driver, COMFY_PROMPT)

  const before = new Set(await recordIds(driver))

  await clickGenerate(driver)

  const cardId = await waitFor(async () => {
    const ids = await recordIds(driver)

    return ids.find((id) => {
      return !before.has(id)
    })
  }, 'the ComfyUI result card')

  const record = await waitFor(async () => {
    const result = await server.api('/api/images')
    const item = result.items.find((candidate) => {
      return candidate.input.prompt === COMFY_PROMPT
    })

    if (item?.status !== 'completed' || item.outputs.length === 0) {
      return null
    }

    return item
  }, 'the ComfyUI record')

  await driver.captureScreenshot('round10-demo-result')
  await driver.evaluate(`document.querySelector('[data-demo-record="${cardId}"]')?.click()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-record="${cardId}"]')`,
    15_000,
    'the opened result card',
  )

  const actual = await hashFile(path.join(root.storageRoot, 'images', record.outputs[0].file))
  const expected = await hashFile(path.join(root.fixturesDir, COMFY_FIXTURE_NAME))

  expectHash(actual, expected, 'ComfyUI image')
  await expectNoKeychain(server)

  const { consoleErrors, notFound } = stopCapture()

  if (notFound.length > 0) {
    throw new Error(`Demo flow hit ${String(notFound.length)} 404s:\n${notFound.join('\n')}`)
  }

  if (consoleErrors.length > 0) {
    throw new Error(`Demo flow logged console errors:\n${consoleErrors.join('\n')}`)
  }
}

/**
 * Rebuilds the 0.5.2 ComfyUI row from the current DOM by putting back the shell
 * and badge classes that lived in that commit. The container CSS is current, so
 * this is the closest equivalent to the old render without the old app.
 */
function oldComfyRowHtml(currentHtml) {
  // Shell and badge classes from git show 0.5.2:ModelCustomRow and EndpointBadge.
  return currentHtml
    .replaceAll('gap-3', 'gap-2')
    .replaceAll('rounded-control', 'rounded-lg')
    .replaceAll('hover:bg-hover-strong', 'hover:bg-white/6')
    .replaceAll('bg-hover', 'bg-white/5')
    .replaceAll('rounded-chip', 'rounded-md')
    .replace(/\sdata-demo-model="[^"]*"/, '')
}

async function runComfyCompare(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')

  await driver.evaluate(
    `window.__e2e.all('main[data-landmark="studio-main"]:not([hidden]) [data-demo-model-trigger="image"]')[0]?.click()`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model="${COMFY_PRESET}"]')`,
    15_000,
    'the ComfyUI picker row',
  )

  const selector = `[data-demo-model="${COMFY_PRESET}"]`

  await driver.evaluate(`window.__e2e.all('${selector}')[0]?.scrollIntoView({ block: 'center' })`)
  await sleep(200)
  await driver.captureScreenshot('comfy-current-row')

  const currentHtml = await driver.evaluate(`window.__e2e.all('${selector}')[0]?.outerHTML ?? ''`)
  const bodyBefore = await driver.evaluate(`document.body.innerHTML`)
  const oldHtml = oldComfyRowHtml(currentHtml)
  const frame = (label, html) => {
    return `<section style="width:420px"><p style="margin:0 0 8px;font-size:12px;color:var(--color-fg-2)">${label}</p><div style="padding:8px;border:1px solid var(--color-hover-strong);border-radius:12px;background:var(--color-surface)">${html}</div></section>`
  }
  const page = `<div style="min-height:100vh;padding:32px;background:var(--color-surface-2);color:var(--color-fg)"><div style="display:flex;gap:32px;align-items:flex-start">${frame('0.5.2', oldHtml)}${frame('0.6.0', currentHtml)}</div></div>`

  await driver.evaluate(`document.body.innerHTML = ${JSON.stringify(page)}`)
  await sleep(200)
  await driver.captureScreenshot('comfy-0.5.2-vs-0.6.0')

  await driver.evaluate(`document.body.innerHTML = ${JSON.stringify(bodyBefore)}`)
}

function serverEnv(width) {
  const root = rootFor(width)

  return {
    STORAGE_ROOT: root.storageRoot,
    DEMO_FIXTURES: root.fixturesFile,
    DEMO_SESSION_TOKEN: DEMO_TOKEN,
  }
}

export const widths = WIDTHS

export const globs = ['src/server/providers/mock/**', 'src/server/demo/**']

export const demoCases = [
  {
    name: 'demo/fixture-generate',
    run: runFixtureGenerate,
    needsSeed: false,
    serverEnv,
    storageRoot: (width) => rootFor(width).storageRoot,
    browserMode: true,
  },
  {
    name: 'demo/short-fixture',
    run: runShortFixture,
    needsSeed: false,
    serverEnv,
    storageRoot: (width) => rootFor(width).storageRoot,
    browserMode: true,
  },
  {
    name: 'demo/tool-run',
    run: runToolFixture,
    needsSeed: false,
    serverEnv,
    storageRoot: (width) => rootFor(width).storageRoot,
    browserMode: true,
  },
  {
    name: 'demo/comfyui-row',
    run: runComfyRow,
    needsSeed: false,
    serverEnv,
    storageRoot: (width) => rootFor(width).storageRoot,
    browserMode: true,
  },
  {
    name: 'demo/comfyui-compare',
    run: runComfyCompare,
    needsSeed: false,
    serverEnv,
    storageRoot: (width) => rootFor(width).storageRoot,
    browserMode: true,
  },
]
