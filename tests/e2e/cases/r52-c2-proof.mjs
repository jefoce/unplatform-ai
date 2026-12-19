import fs from 'node:fs/promises'

import { seedImage, seedVideo } from '../lib/server.mjs'

import {
  captureDpr2,
  dropFile,
  gotoTab,
  openApp,
  openImagePicker,
  setPrompt,
  setView,
} from '../lib/dom.mjs'

const WAIT_MS = 15_000
const PROOF_SUFFIX = process.argv.includes('--proof-after') ? 'after' : 'before'
const SAMPLE_IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const SAMPLE_JPG = await fs.readFile(new URL('../../fixtures/media/sample.jpg', import.meta.url))
const SAMPLE_IMAGE_BASE64 = SAMPLE_IMAGE.toString('base64')
const SAMPLE_JPG_BASE64 = SAMPLE_JPG.toString('base64')

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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
}

async function waitForDialog(driver, text) {
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    WAIT_MS,
    `the ${text} confirm`,
  )
  await delay(300)
}

async function waitForNoDialog(driver, text) {
  await driver.waitFor(
    `!window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    WAIT_MS,
    `the ${text} confirm to close`,
  )
}

async function clickDialogButton(driver, text, label) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => node.innerText.includes(${JSON.stringify(text)}))
    const button = dialog === undefined ? undefined : [...dialog.querySelectorAll('button')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${text} confirm has no ${label} button`)
  }
}

async function shot(driver, name, width) {
  const file = await driver.captureScreenshot(`${name}-${PROOF_SUFFIX}-${String(width)}`)

  console.log(`# screenshot ${file}`)
}

async function p1ClearConfirm(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setPrompt(driver, `proof clear ${String(Date.now())}`)
  await driver.click('[data-clear-draft]')
  await waitForDialog(driver, 'Clear prompt and inputs?')
  await shot(driver, 'r52-c2-p1-clear-confirm', width)
  await clickDialogButton(driver, 'Clear prompt and inputs?', 'Cancel')
  await waitForNoDialog(driver, 'Clear prompt and inputs?')
}

async function p1DeleteUpload(context) {
  const { driver, server, width, height } = context

  await uploadFile({
    server,
    name: 'r52-proof.png',
    type: 'image/png',
    bytes: SAMPLE_IMAGE,
  })
  await openApp(context)
  await gotoTab(driver, 'Image')
  await openImagePicker(driver)
  await driver.waitFor(`window.__e2e.exists('[data-upload-id]')`, WAIT_MS, 'the upload tile')
  await driver.hover('[data-upload-id]')
  await driver.clickLabel('Delete upload')
  await waitForDialog(driver, 'Delete upload?')
  await shot(driver, 'r52-c2-p1-delete-upload', width)
  await captureDpr2({
    driver,
    width,
    height,
    name: `upload-delete-confirm-${String(width)}`,
  })
  await clickDialogButton(driver, 'Delete upload?', 'Cancel')
  await waitForNoDialog(driver, 'Delete upload?')
  await driver.clickLabel('Close picker')
}

async function waitForReferenceImages(driver, selector) {
  await driver.waitFor(
    `(() => {
      const images = window.__e2e.all(${JSON.stringify(`${selector} img`)})
      return images.length >= 2 && images.every((image) => image.complete && image.naturalWidth > 0)
    })()`,
    WAIT_MS,
    'the reference thumbnails',
  )
  await delay(300)
}

async function p2VideoReferences(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    WAIT_MS,
    'the video references box',
  )
  await dropFile(driver, 'proof-video-ref-1.png', 'image/png', SAMPLE_IMAGE_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-references-box] [data-reference-id]').length === 1`,
    WAIT_MS,
    'the first video reference',
  )
  await dropFile(driver, 'proof-video-ref-2.jpg', 'image/jpeg', SAMPLE_JPG_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-references-box] [data-reference-id]').length === 2`,
    WAIT_MS,
    'the second video reference',
  )
  await waitForReferenceImages(driver, '[data-references-box]')
  await driver.waitFor(
    `document.querySelector('[data-references-box] .grid')?.classList.contains('grid-cols-4') === true`,
    WAIT_MS,
    'the video reference grid layout',
  )
  await shot(driver, 'r52-c2-p2-video-references', width)
}

async function p2ImageReferences(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await dropFile(driver, 'proof-image-ref-1.png', 'image/png', SAMPLE_IMAGE_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === 1`,
    WAIT_MS,
    'the first image reference',
  )
  await dropFile(driver, 'proof-image-ref-2.jpg', 'image/jpeg', SAMPLE_JPG_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === 2`,
    WAIT_MS,
    'the second image reference',
  )
  await waitForReferenceImages(driver, '[data-image-references]')
  await driver.waitFor(
    `(() => {
      const row = document.querySelector('[data-image-references]')
      return row !== null && row.classList.contains('flex') && row.classList.contains('h-16')
    })()`,
    WAIT_MS,
    'the image reference row layout',
  )
  await shot(driver, 'r52-c2-p2-image-references', width)
}

async function closeModelPicker(driver) {
  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await driver.waitFor(
    `!window.__e2e.exists('[data-model-menu]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function captureModelPicker(context, tab, kind, name) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, tab)
  await driver.click(`[data-demo-model-trigger="${kind}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-model-menu]') && window.__e2e.all('[data-demo-model]').length > 0`,
    WAIT_MS,
    'the model picker rows',
  )
  await delay(300)
  await shot(driver, name, width)
  await closeModelPicker(driver)
}

async function p3VideoModelPicker(context) {
  await captureModelPicker(context, 'Video', 'video', 'r52-c2-p3-video-model-picker')
}

async function p3ImageModelPicker(context) {
  await captureModelPicker(context, 'Image', 'image', 'r52-c2-p3-image-model-picker')
}

async function closeHistoryViewer(driver) {
  await driver.clickLabel('Close')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')
}

async function p4HistoryViewer(context) {
  const { driver, server, width } = context
  const stamp = String(Date.now())
  const image = await seedImage(server, `e2e r52 viewer image ${stamp}`)
  const imageOutput = image.outputs.find((output) => {
    return output.status === 'saved'
  })

  if (imageOutput === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const video = await seedVideo(server, `e2e r52 viewer video ${stamp}`, { resolution: '480p' })

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${imageOutput.id} [aria-label="Open image details"]')`,
    WAIT_MS,
    'the image tile',
  )
  await driver.click(`#history-item-${imageOutput.id} [aria-label="Open image details"]`)
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"] img').some((node) => node.getAttribute('aria-hidden') !== 'true' && node.complete && node.naturalWidth > 0)`,
    WAIT_MS,
    'the viewer image',
  )
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-media-stage]')`,
    WAIT_MS,
    'the image viewer stage',
  )
  await delay(300)
  await shot(driver, 'r52-c2-p4-history-image-viewer', width)
  await closeHistoryViewer(driver)

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${video.id} [aria-label="Open video details"]')`,
    WAIT_MS,
    'the video tile',
  )
  await driver.click(`#history-item-${video.id} [aria-label="Open video details"]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-media-stage]')`,
    WAIT_MS,
    'the video viewer stage',
  )
  await delay(600)
  await shot(driver, 'r52-c2-p4-history-video-viewer', width)
  await closeHistoryViewer(driver)
}

async function chooseTool(driver, label) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const found = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!found) {
    throw new Error(`No usable ${label} menu item`)
  }
}

async function p5StatusPill(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, `e2e r52 status ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })
  const tile = `#history-item-${record.id}`

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await chooseTool(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel',
    )
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'the upscale run button',
    )
    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-status-pill] [role="img"]')`,
      WAIT_MS,
      'the status pill progress ring',
    )
    await delay(100)
    await shot(driver, 'r52-c2-p5-status-pill', width)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/ui/confirm.ts',
  'src/ui/ConfirmDialog.tsx',
  'src/features/history/actions/**',
  'src/features/media-picker/uploads/**',
  'src/features/shared/references/**',
  'src/features/generator/references/**',
  'src/features/image-generator/ImageReferences.tsx',
  'src/features/image-generator/drop-image-reference.ts',
  'src/features/image-generator/MaskReferenceCard.tsx',
  'src/features/generator/model/**',
  'src/ui/ProgressRing.tsx',
  'src/core/media/aspect.ts',
  'src/lib/feed/output-items.ts',
  'src/ui/MediaStage.tsx',
  'src/features/history/list/HistoryModal*.tsx',
  'src/features/preview/**',
]

export const r52ProofCases = [
  {
    name: 'r52-c2/p1-clear-confirm',
    run: p1ClearConfirm,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p1-delete-upload',
    run: p1DeleteUpload,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p2-video-references',
    run: p2VideoReferences,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p2-image-references',
    run: p2ImageReferences,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p3-video-model-picker',
    run: p3VideoModelPicker,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p4-history-viewer',
    run: p4HistoryViewer,
    needsSeed: false,
    fresh: true,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
  {
    name: 'r52-c2/p3-image-model-picker',
    run: p3ImageModelPicker,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'r52-c2/p5-status-pill',
    run: p5StatusPill,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_TOOL_FRAME_HOLD_MS: '30' },
  },
]
