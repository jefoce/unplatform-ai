import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'

import { gotoTab, openApp, pickerTab, resetLocal, setView, waitPicker } from '../lib/dom.mjs'
import { TEMP_BASE } from '../lib/cdp.mjs'
import { readBlurPreviewRenders, resetBlurPreviewRenders } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 60_000
const FIRST_STEP_MS = 15_000
const POLL_MS = 250
const CANVAS = '[data-mask-canvas]'
const EDITOR = '[data-clean-up-editor]'
const SUBMIT = '[data-clean-up-submit]'
const PHOTO = new URL('../../fixtures/engines/photo.jpg', import.meta.url)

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

function missingModelEnv() {
  const modelsDir = fsSync.mkdtempSync(path.join(TEMP_BASE, 'tool-upload-models-'))

  return {
    E2E_MODEL_DOWNLOAD: 'success',
    UNPLATFORM_MODELS_DIR: modelsDir,
  }
}

async function uploadImage(server, name) {
  const bytes = await fs.readFile(PHOTO)
  const form = new FormData()

  form.append('file', new Blob([bytes], { type: 'image/jpeg' }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name} failed: ${String(response.status)}`)
  }

  const items = await response.json()

  assert(Array.isArray(items) && items.length === 1, 'The upload returned no item')

  return items[0]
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

async function enterTool(driver, tool) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="${tool}"]')`,
    WAIT_MS,
    `the ${tool} tool bar`,
  )
}

async function pickUpload(driver, name) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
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

async function waitCatalogLoaded(driver) {
  await driver.waitFor(
    `(() => {
      const names = performance.getEntriesByType('resource').map((entry) => entry.name)
      return (
        names.some((name) => name.includes('/api/models/builtin')) &&
        names.some((name) => name.includes('/api/system/capabilities'))
      )
    })()`,
    WAIT_MS,
    'the model catalog and capabilities',
  )
  await sleep(200)
}

async function installBlurProbe(driver) {
  await driver.evaluate(`(() => {
    if (window.__blurPreviewCalls !== undefined) return
    window.__blurPreviewCalls = []
    const original = window.fetch.bind(window)
    window.fetch = (...args) => {
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      const request = original(...args)
      if (url.includes('/api/tools/blur-preview')) {
        request.then((response) => {
          window.__blurPreviewCalls.push({ status: response.status, url })
        }).catch(() => {
          window.__blurPreviewCalls.push({ status: 0, url })
        })
      }
      return request
    }
  })()`)
}

async function openBlurOptions(driver) {
  await driver.mouseClick('[data-image-prompt-bar] [aria-label^="Blur "]')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="Blur"]') || window.__e2e.exists('[data-download-run]') || window.__e2e.exists('[data-blur-bar-preview] [data-blur-bar-preview-image]')`,
    WAIT_MS,
    'the Blur options popover, model dialog or preview',
  )
}

async function blurPreviewForUploadCase(context) {
  const { driver, server, width } = context
  const upload = await uploadImage(server, 'saved-photo.jpg')

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('[data-image-prompt-bar]')`, WAIT_MS, 'the image bar')
    await enterTool(driver, 'blur_background')
    await pickUpload(driver, 'saved-photo.jpg')
    await waitCatalogLoaded(driver)
    await resetBlurPreviewRenders(server)
    await installBlurProbe(driver)
    await openBlurOptions(driver)

    try {
      await driver.waitFor(
        `window.__e2e.exists('[data-download-run]') || window.__e2e.exists('[data-blur-bar-preview] [data-blur-bar-preview-image]')`,
        FIRST_STEP_MS,
        'the Blur model dialog or live preview for an upload input',
      )
    } catch (error) {
      const calls = await driver.evaluate(`window.__blurPreviewCalls ?? []`)
      throw new Error(
        `No Blur preview request, overlay or model dialog for an upload input (requests=${String(calls.length)})`,
        { cause: error },
      )
    }

    if (await driver.evaluate(`window.__e2e.exists('[data-download-run]')`)) {
      const downloadActions = await driver.evaluate(
        `document.querySelectorAll('[data-download-run]').length`,
      )

      assert(
        downloadActions === 1,
        `Expected one Blur model dialog, found ${String(downloadActions)}`,
      )

      await driver.click('[data-download-run]')
      await driver.waitFor(
        `!window.__e2e.exists('[data-download-run]') && !window.__e2e.exists('[data-download-cancel]') && !window.__e2e.exists('[role="dialog"] [role="progressbar"]')`,
        WAIT_MS,
        'the Blur model dialog to close after the mock download',
      )
    }

    if (!(await driver.evaluate(`window.__e2e.exists('[role="dialog"] [aria-label="Blur"]')`))) {
      await openBlurOptions(driver)
    }

    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-blur-bar-preview] [data-blur-bar-preview-image]')
        return (
          image !== null &&
          image.complete &&
          image.naturalWidth > 0 &&
          image.src.startsWith('data:image/png;base64,')
        )
      })()`,
      WAIT_MS,
      'the live Blur preview image for the upload input',
    )

    const calls = await driver.evaluate(`window.__blurPreviewCalls ?? []`)
    const rendered = await readBlurPreviewRenders(server)

    assert(
      calls.some((entry) => entry.status === 200),
      `No successful /api/tools/blur-preview request for the upload input: ${JSON.stringify(calls)}`,
    )
    assert(rendered > 0, 'The Blur preview engine rendered no frame')
    await driver.captureScreenshot(`tool-upload-blur-preview-${String(width)}`)
  } finally {
    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function paintMask(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The clean up canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.35
  const endX = startX + rect.width * 0.3

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 20; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 20,
      y: startY,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function waitNewCleanUpItem(server, before, uploadId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api('/api/images?limit=100')
    const created = page.items.find((item) => {
      return (
        !before.has(item.id) &&
        item.status === 'completed' &&
        item.tool?.role === 'clean_up' &&
        item.tool?.sourceUploadId === uploadId
      )
    })

    if (created !== undefined) {
      return created
    }

    await sleep(POLL_MS)
  }

  throw new Error('The Clean up run created no new image item')
}

async function cleanUpUploadResultCase(context) {
  const { driver, server, width } = context
  const upload = await uploadImage(server, 'saved-photo.jpg')
  const before = new Set(
    (await server.api('/api/images?limit=100')).items.map((item) => {
      return item.id
    }),
  )

  let created = null

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('[data-image-prompt-bar]')`, WAIT_MS, 'the image bar')
    await enterTool(driver, 'clean_up')
    await pickUpload(driver, 'saved-photo.jpg')
    await waitCatalogLoaded(driver)

    const disabled = await driver.evaluate(
      `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.disabled ?? null`,
    )

    if (disabled !== false) {
      throw new Error('The Clean up Generate button is disabled for an upload input')
    }

    await driver.mouseClick('[data-image-prompt-bar] [data-tool-bar-primary]')

    await driver.waitFor(
      `window.__e2e.exists('[data-download-run]') || window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      FIRST_STEP_MS,
      'the Clean up model download dialog or mask editor for an upload input',
    )

    if (await driver.evaluate(`window.__e2e.exists('[data-download-run]')`)) {
      await driver.captureScreenshot(`tool-upload-clean-up-download-${String(width)}`)
      await driver.click('[data-download-run]')
      await driver.waitFor(
        `!window.__e2e.exists('[data-download-run]')`,
        WAIT_MS,
        'the Clean up model dialog to close after the mock download',
      )
    }

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      WAIT_MS,
      'the clean up mask editor',
    )
    await driver.waitFor(
      `document.querySelector('[data-mask-bar]')?.dataset.maskReady === 'true'`,
      WAIT_MS,
      'the clean up mask editor to finish loading',
    )
    await paintMask(driver)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(EDITOR)})?.dataset.cleanUpResult === 'true'`,
      WAIT_MS,
      'the clean up preview result',
    )
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-clean-up-editor] img[src*="/api/tools/clean-up/preview"]')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the clean up preview image to load',
    )
    await driver.captureScreenshot(`tool-upload-clean-up-mask-${String(width)}`)
    await driver.mouseClick(SUBMIT)
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      WAIT_MS,
      'the clean up editor to close after apply',
    )
    created = await waitNewCleanUpItem(server, before, upload.id)
    const output = created.outputs.find((entry) => {
      return entry.status === 'saved'
    })

    assert(output !== undefined, 'The new Clean up item has no saved output')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      WAIT_MS,
      'the new Clean up history tile',
    )
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('#history-item-${output.id} img')
        if (image === null || !image.complete || image.naturalWidth === 0) return false
        const opacity = Number(getComputedStyle(image).opacity)
        return opacity === 1 && image.getAnimations().every((animation) => animation.playState !== 'running')
      })()`,
      WAIT_MS,
      'the new Clean up history thumbnail to finish fading in',
    )
    await driver.captureScreenshot(`tool-upload-clean-up-result-${String(width)}`)
  } finally {
    if (created !== null) {
      await server.api(`/api/images/${created.id}`, { method: 'DELETE' }).catch(() => null)
    }

    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const toolUploadModelCases = [
  {
    name: 'tools/blur-upload-preview',
    run: blurPreviewForUploadCase,
    serverEnv: missingModelEnv,
  },
  {
    name: 'tools/clean-up-upload-result',
    run: cleanUpUploadResultCase,
    serverEnv: missingModelEnv,
  },
]
