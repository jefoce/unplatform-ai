import {
  clickGenerate,
  gotoTab,
  openApp,
  resetLocal,
  setPrompt,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const POLL_MS = 250
const SEED_TOOLTIP = 'This workflow has no seed input'
const VIDEO_SCOPE = '[data-generator-panel]'
const IMAGE_SCOPE = '[data-image-prompt-bar]'

export const widths = [1440, 2560]

export const globs = [
  'src/core/presets/**',
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/server/providers/**',
  'src/server/jobs/**',
]

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function seedChipSelector(scope) {
  return `${scope} [data-prompt-chip="seed"]`
}

async function selectStaticModel(context, kind, id) {
  const { driver } = context

  await driver.click(`[data-demo-model-trigger="${kind}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${kind} model picker`,
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )
  await driver.evaluate(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]').click()`,
  )
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${id} model picker to close`,
  )
}

async function selectCustomModel(context, kind, title, badge = 'CU1') {
  const { driver } = context

  await driver.click(`[data-demo-model-trigger="${kind}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${kind} model picker`,
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes(${JSON.stringify(badge)}) && node.innerText.includes(${JSON.stringify(title)}))`,
    WAIT_MS,
    `${title} model row`,
  )

  const clicked = await driver.evaluate(`(() => {
    const row = window.__e2e.all('button').find((node) => node.innerText.includes(${JSON.stringify(badge)}) && node.innerText.includes(${JSON.stringify(title)}))
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  assert(clicked, `could not select ${title}`)

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${title} model picker to close`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model-trigger="${kind}"]') && document.querySelector('[data-demo-model-trigger="${kind}"]')?.innerText.includes(${JSON.stringify(title)})`,
    WAIT_MS,
    `${title} model chip`,
  )
}

async function readSeedChip(driver, scope) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector(${JSON.stringify(seedChipSelector(scope))})
    if (chip === null) return null
    return { disabled: chip.disabled === true, text: chip.innerText.trim() }
  })()`)
}

async function assertSeedShown(context, scope, label) {
  const { driver } = context
  const info = await readSeedChip(driver, scope)

  assert(info !== null, `${label}: the seed control should be shown`)
  assert(info.disabled === false, `${label}: the seed control should be enabled`)
}

async function assertSeedHidden(context, scope, label) {
  const { driver } = context
  const exists = await driver.evaluate(
    `window.__e2e.exists(${JSON.stringify(seedChipSelector(scope))})`,
  )

  assert(!exists, `${label}: the seed control should be hidden`)
}

async function assertSeedDisabled(context, scope, label, name) {
  const { driver, width } = context
  const info = await readSeedChip(driver, scope)

  assert(info !== null, `${label}: the seed control should be shown`)
  assert(info.disabled === true, `${label}: the seed control should be disabled`)

  await driver.hover(seedChipSelector(scope))
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.includes(${JSON.stringify(SEED_TOOLTIP)}))`,
    8_000,
    `${label}: the no seed input tooltip`,
  )

  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${String(width)}`)
  console.log(`# proof ${shot}`)
}

async function setFixedSeed(context, scope) {
  const { driver } = context

  await driver.click(seedChipSelector(scope))
  await driver.waitFor(
    `document.querySelector('[role="switch"][aria-label="Random seed"]')?.getAttribute('aria-checked') === 'true'`,
    WAIT_MS,
    'the random seed switch',
  )
  await driver.click('[role="switch"][aria-label="Random seed"]')
  await driver.waitFor(
    `document.querySelector('[role="switch"][aria-label="Random seed"]')?.getAttribute('aria-checked') === 'false'`,
    WAIT_MS,
    'the fixed seed switch',
  )
  await driver.waitFor(
    `document.querySelector('[aria-label="Seed value"]')?.disabled === false`,
    WAIT_MS,
    'the seed value input',
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Seed value"]')`,
    WAIT_MS,
    'the seed popover to close',
  )
}

async function waitImageForPrompt(server, prompt) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)
    const record = result.items.find((item) => {
      return item.input.prompt === prompt
    })

    if (record !== undefined) {
      if (record.status === 'failed') {
        throw new Error(`Image generation failed for ${prompt}`)
      }

      if (record.status === 'completed' && record.outputs.length > 0) {
        return record
      }
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for image ${prompt}`)
}

async function waitVideoForPrompt(server, prompt) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api(`/api/generations?limit=20&q=${encodeURIComponent(prompt)}`)
    const record = result.items.find((item) => {
      return item.input.prompt === prompt
    })

    if (record !== undefined) {
      const detail = await server.api(`/api/generations/${record.id}`)

      if (detail.status === 'failed') {
        throw new Error(`Video generation failed for ${prompt}`)
      }

      if (detail.status === 'completed') {
        return detail
      }
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for video ${prompt}`)
}

async function readMockBody(server, provider, kind) {
  return server.api(`/api/dev/mock-body?provider=${provider}&kind=${kind}`)
}

async function submitAndWait(context, kind, prompt) {
  const { driver, server } = context

  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  return kind === 'image' ? waitImageForPrompt(server, prompt) : waitVideoForPrompt(server, prompt)
}

function assertSentSeed(body, record, label) {
  assert(
    typeof body.seed === 'number',
    `${label}: the request body should send a seed, got ${JSON.stringify(body)}`,
  )
  assert(
    body.seed === record.input.seed,
    `${label}: the request seed ${String(body.seed)} did not match ${String(record.input.seed)}`,
  )
}

function assertNoSeed(body, label) {
  assert(
    !Object.hasOwn(body, 'seed'),
    `${label}: the request body should omit seed, got ${JSON.stringify(body)}`,
  )
}

async function seededOpenRouterVideo(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft, STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await selectStaticModel(context, 'video', 'wan-3.0')
  await assertSeedShown(context, VIDEO_SCOPE, 'Wan video')
  await setFixedSeed(context, VIDEO_SCOPE)

  const prompt = `e2e seed wan ${String(width)} ${String(Date.now())}`
  const record = await submitAndWait(context, 'video', prompt)
  const body = await readMockBody(server, 'openrouter', 'video')

  assertSentSeed(body, record, 'OpenRouter seeded video')
}

async function seedlessOpenRouterVideo(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft, STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await selectStaticModel(context, 'video', 'flux-3-1-video')
  await assertSeedHidden(context, VIDEO_SCOPE, 'FLUX 3.1 Video')

  const prompt = `e2e seed flux ${String(width)} ${String(Date.now())}`
  await submitAndWait(context, 'video', prompt)
  const body = await readMockBody(server, 'openrouter', 'video')

  assertNoSeed(body, 'OpenRouter seedless video')
}

async function seededOpenRouterImage(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectStaticModel(context, 'image', 'seedream-5-0-pro')
  await assertSeedShown(context, IMAGE_SCOPE, 'Seedream 5 Pro image')
  await setFixedSeed(context, IMAGE_SCOPE)

  const prompt = `e2e seed seedream ${String(width)} ${String(Date.now())}`
  const record = await submitAndWait(context, 'image', prompt)
  const body = await readMockBody(server, 'openrouter', 'image')

  assertSentSeed(body, record, 'OpenRouter seeded image')
}

async function seedlessOpenRouterImage(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectStaticModel(context, 'image', 'gpt-image-2.6-sunburst')
  await assertSeedHidden(context, IMAGE_SCOPE, 'GPT Image')

  const prompt = `e2e seed gpt ${String(width)} ${String(Date.now())}`
  await submitAndWait(context, 'image', prompt)
  const body = await readMockBody(server, 'openrouter', 'image')

  assertNoSeed(body, 'OpenRouter seedless image')
}

async function seededComfyImage(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectCustomModel(context, 'image', 'SDXL Image (local)')
  await assertSeedShown(context, IMAGE_SCOPE, 'ComfyUI seeded image')
  await setFixedSeed(context, IMAGE_SCOPE)

  const prompt = `e2e seed sdxl ${String(width)} ${String(Date.now())}`
  const record = await submitAndWait(context, 'image', prompt)
  const body = await readMockBody(server, 'custom', 'image')

  assertSentSeed(body, record, 'ComfyUI seeded image')
}

async function seedlessComfyImage(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectCustomModel(context, 'image', 'Z-Image')
  await assertSeedDisabled(
    context,
    IMAGE_SCOPE,
    'ComfyUI seedless image',
    'seed-custom-image-disabled',
  )

  const prompt = `e2e seed z-image ${String(width)} ${String(Date.now())}`
  await submitAndWait(context, 'image', prompt)
  const body = await readMockBody(server, 'custom', 'image')

  assertNoSeed(body, 'ComfyUI seedless image')
}

async function seededComfyVideo(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft, STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await selectCustomModel(context, 'video', 'Wan 2.2 T2V (local)')
  await assertSeedShown(context, VIDEO_SCOPE, 'ComfyUI seeded video')
  await setFixedSeed(context, VIDEO_SCOPE)

  const prompt = `e2e seed wan local ${String(width)} ${String(Date.now())}`
  const record = await submitAndWait(context, 'video', prompt)
  const body = await readMockBody(server, 'custom', 'video')

  assertSentSeed(body, record, 'ComfyUI seeded video')
}

async function seedlessComfyVideo(context) {
  const { driver, server, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft, STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await selectCustomModel(context, 'video', 'Seedless Video (local)')
  await assertSeedDisabled(
    context,
    VIDEO_SCOPE,
    'ComfyUI seedless video',
    'seed-custom-video-disabled',
  )

  const prompt = `e2e seed local seedless ${String(width)} ${String(Date.now())}`
  await submitAndWait(context, 'video', prompt)
  const body = await readMockBody(server, 'custom', 'video')

  assertNoSeed(body, 'ComfyUI seedless video')
}

export const seedUiCases = [
  {
    name: 'seed/openrouter-video-seeded',
    run: seededOpenRouterVideo,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/openrouter-video-seedless',
    run: seedlessOpenRouterVideo,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/openrouter-image-seeded',
    run: seededOpenRouterImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/openrouter-image-seedless',
    run: seedlessOpenRouterImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/comfyui-image-seeded',
    run: seededComfyImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/comfyui-image-seedless',
    run: seedlessComfyImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/comfyui-video-seeded',
    run: seededComfyVideo,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'seed/comfyui-video-seedless',
    run: seedlessComfyVideo,
    needsSeed: false,
    fresh: true,
  },
]
