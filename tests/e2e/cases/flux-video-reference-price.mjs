import fs from 'node:fs/promises'

import {
  clearPrompt,
  dropFile,
  gotoTab,
  openApp,
  replacePrompt,
  waitForToastsToClear,
} from '../lib/dom.mjs'

const WAIT_MS = 30_000
const COMPLETE_MS = 60_000
const POLL_MS = 250
const PROMPT =
  "Cinematic 5-second shot, night, snowy city rooftops, New Year's Eve. 0-1s: Close-up of a brass pocket watch in a gloved hand, the second hand ticking from 11:59:58 to 11:59:59, snowflakes falling on the glass, warm gold rim light. 1-3s: Camera pulls back fast and tracks sideways as Mira, a young courier with a silver-white bob, navy puffer jacket and cranberry scarf, leaps between two rooftops, glowing envelope in hand, scarf whipping, city lights blurred below. 3-5s: She lands, snaps the envelope open at the exact moment of midnight. Golden light bursts from it and rises into the sky, then blooms into huge gold and red fireworks over the skyline. She looks up, laughing, firework glow on her face. Slow-motion snow sparkles in the light. Camera: smooth handheld tracking, then a low-angle hero shot. Style: cinematic animated film, volumetric light, shallow depth of field, rich contrast, 24fps, magical and joyful."
const PNG_BASE64 = (
  await fs.readFile(new URL('../../fixtures/matting/subject-320.png', import.meta.url))
).toString('base64')

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/**',
  'src/core/pricing/**',
  'src/core/validation/**',
  'src/server/services/estimate-generation.ts',
  'src/app/api/generations/estimate/**',
]

async function selectFluxVideo(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-model-trigger="video"]')`,
    WAIT_MS,
    'the video model chip',
  )
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model="flux-3-1-video"]') !== null`,
    WAIT_MS,
    'the FLUX 3.1 Video row',
  )
  await driver.evaluate(
    `document.querySelector('[data-model-menu] [data-demo-model="flux-3-1-video"]').click()`,
  )
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function selectResolution720p(driver) {
  const opened = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('button').find((button) => {
      return (button.getAttribute('aria-label') ?? '').startsWith('Resolution ') &&
        button.getClientRects().length > 0
    })
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('the Resolution trigger was not found')
  }

  await driver.waitFor(
    `[...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].some((button) => {
      return button.innerText.trim().startsWith('720p')
    })`,
    WAIT_MS,
    'the 720p resolution option',
  )
  await driver.evaluate(`(() => {
    const option = [...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].find((button) => {
      return button.innerText.trim().startsWith('720p')
    })
    if (option === undefined) return
    option.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Resolution 720p"]')`,
    WAIT_MS,
    'the selected 720p resolution',
  )
}

async function attachReference(driver) {
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    WAIT_MS,
    'the references box',
  )
  await dropFile(driver, 'flux-reference.png', 'image/png', PNG_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-references-box] [data-reference-id]').length === 1`,
    WAIT_MS,
    'one image reference',
  )
}

async function readDraftState(driver) {
  return driver.evaluate(`(() => {
    const footer = document.querySelector('[data-generate-footer]')
    const promptCard = document.querySelector('[data-prompt-card]')
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    const button = action?.querySelector('button') ?? null
    const chip = document.querySelector('[data-generator-panel] [data-model-chip]')
    const audioChip = document.querySelector('[data-prompt-chip="audio"]')
    const finalPrice = footer?.querySelector('[data-price-final]')?.innerText ?? null
    const listPrice = footer?.querySelector('[data-price-list]')?.innerText ?? null

    return {
      finalPrice,
      listPrice,
      isBusy: button?.getAttribute('aria-busy') === 'true',
      isDisabled: button ? button.disabled : true,
      badgeCount: promptCard?.querySelectorAll('[data-error-indicator]').length ?? 0,
      badgeLabel: promptCard?.querySelector('[data-error-indicator]')?.getAttribute('aria-label') ?? null,
      chipText: chip?.innerText ?? '',
      resolution: document.querySelector('[aria-label^="Resolution "]')?.getAttribute('aria-label') ?? null,
      aspect: document.querySelector('[aria-label^="Aspect ratio "]')?.getAttribute('aria-label') ?? null,
      duration: document.querySelector('[aria-label^="Duration "]')?.getAttribute('aria-label') ?? null,
      quality: document.querySelector('[aria-label^="Quality: "]')?.getAttribute('aria-label') ?? null,
      audio: audioChip?.innerText.trim() ?? null,
      audioLabel: audioChip?.getAttribute('aria-label') ?? null,
      references: document.querySelectorAll('[data-references-box] [data-reference-id]').length,
    }
  })()`)
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function waitForPrice(driver, label, expectedBadgeCount) {
  const condition = `(() => {
      const footer = document.querySelector('[data-generate-footer]')
      const promptCard = document.querySelector('[data-prompt-card]')
      const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
        return node.getClientRects().length > 0 && node.closest('[inert]') === null
      })
      const button = action?.querySelector('button')
      if (footer === null || promptCard === null || button === undefined) return false
      return footer.querySelector('[data-price-final]')?.innerText === '$0.325' &&
        footer.querySelector('[data-price-list]')?.innerText === '$0.65' &&
        button.getAttribute('aria-busy') !== 'true' &&
        promptCard.querySelectorAll('[data-error-indicator]').length === ${String(expectedBadgeCount)}
    })()`

  await driver.waitFor(condition, WAIT_MS, `${label} settled price`)
}

async function assertDraft(state, label) {
  assert(
    state.finalPrice === '$0.325',
    `${label}: final price was ${JSON.stringify(state.finalPrice)}`,
  )
  assert(state.listPrice === '$0.65', `${label}: list price was ${JSON.stringify(state.listPrice)}`)
  assert(
    state.chipText.includes('FLUX 3.1 Video'),
    `${label}: model chip text was ${JSON.stringify(state.chipText)}`,
  )
  assert(
    state.chipText.includes('50% off'),
    `${label}: model chip did not derive 50% off from the quote, saw ${JSON.stringify(state.chipText)}`,
  )
  assert(!state.isBusy, `${label}: Generate still shows a spinner`)
  assert(!state.isDisabled, `${label}: Generate is disabled`)
  assert(state.badgeCount === 0, `${label}: footer shows ${String(state.badgeCount)} error badge`)
  assert(state.references === 1, `${label}: reference count was ${String(state.references)}`)
  assert(
    state.resolution === 'Resolution 720p',
    `${label}: resolution was ${JSON.stringify(state.resolution)}`,
  )
  assert(
    state.aspect === 'Aspect ratio 16:9',
    `${label}: aspect was ${JSON.stringify(state.aspect)}`,
  )
  assert(
    state.duration === 'Duration 5s',
    `${label}: duration was ${JSON.stringify(state.duration)}`,
  )
  assert(
    state.quality === 'Quality: High',
    `${label}: quality was ${JSON.stringify(state.quality)}`,
  )
  assert(state.audio === 'On', `${label}: audio text was ${JSON.stringify(state.audio)}`)
  assert(
    state.audioLabel === 'Audio on',
    `${label}: audio label was ${JSON.stringify(state.audioLabel)}`,
  )
}

async function captureProof(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: Math.round(context.width / 2),
    y: Math.round(context.height / 2),
  })
  await driver.evaluate(
    `document.activeElement instanceof HTMLElement && document.activeElement.blur()`,
  )
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    WAIT_MS,
    `the tooltip to hide before ${name}`,
  )
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)
  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitForRecord(server, prompt) {
  const deadline = Date.now() + COMPLETE_MS

  while (Date.now() < deadline) {
    const list = await server.api('/api/generations?limit=20')
    const record = list.items.find((item) => {
      return item.input.prompt === prompt
    })

    if (!record) {
      await sleep(POLL_MS)
      continue
    }

    const detail = await server.api(`/api/generations/${record.id}`)

    if (detail.status === 'completed') {
      return detail
    }

    if (detail.status === 'failed') {
      throw new Error(`FLUX reference generation failed: ${String(detail.error ?? 'unknown')}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error('Timed out waiting for the FLUX reference generation')
}

async function fluxReferencePriceCase(context) {
  const { driver, server } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await selectFluxVideo(driver)
  await attachReference(driver)
  await selectResolution720p(driver)

  await waitForPrice(driver, 'empty prompt', 0)
  const emptyState = await readDraftState(driver)
  assert(emptyState.badgeCount === 0, 'empty prompt: expected no prompt error badge yet')
  assert(emptyState.isDisabled, 'empty prompt: Generate should be disabled')
  await driver.evaluate(`(() => {
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    const button = action?.querySelector('button')
    if (button === undefined) return false
    button.focus()
    return true
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.innerText.includes('Prompt is required'))`,
    WAIT_MS,
    'the untouched Generate prompt tooltip',
  )
  await driver.evaluate(
    `document.activeElement instanceof HTMLElement && document.activeElement.blur()`,
  )
  await replacePrompt(driver, 'e2e touched prompt')
  await clearPrompt(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-prompt-card] [data-prompt-error] [data-error-indicator]')`,
    WAIT_MS,
    'the typed and cleared prompt error',
  )
  const touchedState = await readDraftState(driver)
  assert(touchedState.badgeCount === 1, 'touched prompt: expected one prompt error badge')
  assert(
    touchedState.badgeLabel === '1 errors',
    `touched prompt: badge label was ${JSON.stringify(touchedState.badgeLabel)}`,
  )
  await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')
  await driver.waitFor(
    `document.body.innerText.includes('Prompt is required')`,
    WAIT_MS,
    'the empty prompt error text',
  )
  console.log(
    `# flux-video-price ${String(context.width)} touched prompt badge ${String(touchedState.badgeCount)} Prompt is required price ${String(touchedState.finalPrice)} list ${String(touchedState.listPrice)}`,
  )
  await driver.click('[data-prompt-card] [data-prompt-error] [data-error-indicator]')

  await replacePrompt(driver, PROMPT)
  await waitForPrice(driver, `prompt ${String(context.width)}`, 0)
  const state = await readDraftState(driver)
  assertDraft(state, `flux-video-price ${String(context.width)}`)
  await captureProof(context, driver, 'price-flux-video-draft')

  await driver.evaluate(`(() => {
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    const button = action?.querySelector('button')
    if (button === undefined || button.disabled) return
    button.click()
  })()`)
  const record = await waitForRecord(server, PROMPT)
  assert(record.status === 'completed', `generation status was ${String(record.status)}`)
  console.log(`# flux-video-price ${String(context.width)} generated ${record.id}`)
}

export const fluxReferencePriceCases = [
  {
    name: 'pricing/flux-video-reference-draft',
    run: fluxReferencePriceCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_PRICE_DISCOUNT: '0.5' },
  },
]
