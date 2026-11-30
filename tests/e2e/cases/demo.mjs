import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { TEMP_BASE } from '../lib/cdp.mjs'
import { clickGenerate, gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

const WIDTH = 1440
const TIMEOUT_MS = 60_000

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}
const POLL_MS = 250

const REPO_ROOT = process.cwd()
const DEMO_ROOT = await fs.mkdtemp(path.join(TEMP_BASE, 'round10-demo-'))
const STORAGE_ROOT = path.join(DEMO_ROOT, 'storage')
const FIXTURES_DIR = path.join(STORAGE_ROOT, 'fixtures')
const FIXTURES_FILE = path.join(DEMO_ROOT, 'fixtures.json')
const GENERATED_PROMPT = 'round10 fixture image'
const COMFY_PROMPT = 'round10 comfyui image'
const COMFY_PRESET = 'custom.demo-comfy.sdxl-image'
const COMFY_FIXTURE = path.join(FIXTURES_DIR, 'comfy.png')
const UPLOAD_ID = '7a1c5b3e-9f2d-4a6b-8c1d-2e3f4a5b6c7d'
const DEMO_TOKEN = 'a'.repeat(64)

await buildFixtures()

async function buildFixtures() {
  await fs.mkdir(FIXTURES_DIR, { recursive: true })

  await copyFixture('tests/fixtures/matting/subject-320.png', 'generated.png')
  await copyFixture('tests/fixtures/matting/subject-1024.png', 'upscaled.png')
  await copyFixture('tests/fixtures/mask-guide/source.png', 'comfy.png')
  await copyFixture('tests/fixtures/matting/subject-320.png', 'upload-source.png')
  await seedUpload()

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

  await fs.writeFile(FIXTURES_FILE, `${JSON.stringify(fixtures, null, 2)}\n`, { mode: 0o600 })
}

async function seedUpload() {
  const source = path.join(FIXTURES_DIR, 'upload-source.png')
  const bytes = await fs.readFile(source)
  const uploadDir = path.join(STORAGE_ROOT, 'uploads')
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

async function copyFixture(source, name) {
  await fs.copyFile(path.join(REPO_ROOT, source), path.join(FIXTURES_DIR, name))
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

  return fs.access(path.join(STORAGE_ROOT, 'secrets.json')).then(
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
  const { server } = context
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
  const actual = await hashFile(path.join(STORAGE_ROOT, 'images', output.file))
  const expected = await hashFile(path.join(FIXTURES_DIR, 'generated.png'))

  expectHash(actual, expected, 'generated image')
  await expectNoKeychain(server)
}

async function runToolFixture(context) {
  const { server } = context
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
  const expected = await hashFile(path.join(FIXTURES_DIR, 'upscaled.png'))

  expectHash(actual, expected, 'upscaled image')
  await expectNoKeychain(server)
}

function recordIds(driver) {
  return driver.evaluate(
    `window.__e2e.all('main[data-landmark="studio-main"]:not([hidden]) [data-demo-record]').map((node) => node.getAttribute('data-demo-record'))`,
  )
}

async function runComfyRow(context) {
  const { driver, server } = context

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

  const actual = await hashFile(path.join(STORAGE_ROOT, 'images', record.outputs[0].file))
  const expected = await hashFile(COMFY_FIXTURE)

  expectHash(actual, expected, 'ComfyUI image')
  await expectNoKeychain(server)
}

const serverEnv = {
  STORAGE_ROOT,
  DEMO_FIXTURES: FIXTURES_FILE,
  DEMO_SESSION_TOKEN: DEMO_TOKEN,
}

export const widths = [WIDTH]

export const globs = ['src/server/providers/mock/**', 'src/server/demo/**']

export const demoCases = [
  {
    name: 'demo/fixture-generate',
    run: runFixtureGenerate,
    needsSeed: false,
    serverEnv,
    storageRoot: STORAGE_ROOT,
    browserMode: true,
  },
  {
    name: 'demo/tool-run',
    run: runToolFixture,
    needsSeed: false,
    serverEnv,
    storageRoot: STORAGE_ROOT,
    browserMode: true,
  },
  {
    name: 'demo/comfyui-row',
    run: runComfyRow,
    needsSeed: false,
    serverEnv,
    storageRoot: STORAGE_ROOT,
    browserMode: true,
  },
]
