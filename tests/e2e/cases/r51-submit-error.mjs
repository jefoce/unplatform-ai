import fs from 'node:fs/promises'
import path from 'node:path'

import {
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
  waitForToastsToClear,
  waitPicker,
} from '../lib/dom.mjs'
import { connectFolder } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const COMPLETE_MS = 60_000
const ERROR_TEXT = 'Reference 1 is missing. Relink or remove it.'

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)
  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitBrokenTileFit(driver, scopeSelector, label, hasTileRemove = false) {
  const tileExpression = hasTileRemove
    ? `overlay.closest('[data-frame-slot-trigger]')?.firstElementChild ?? overlay.parentElement`
    : 'overlay.parentElement'
  const removeExpression = hasTileRemove
    ? `tile?.querySelector('button[aria-label^="Remove"]') ?? null`
    : 'null'
  const nodeListExpression = hasTileRemove
    ? '[title, ...actions, removeButton]'
    : '[title, ...actions]'

  await driver.waitFor(
    `(() => {
      const scope = document.querySelector(${JSON.stringify(scopeSelector)})
      if (scope === null) return false
      const overlay = scope.querySelector('[data-broken-overlay]')
      if (overlay === null) return false
      const title = overlay.querySelector('[data-broken-title]')
      if (title === null) return false
      const tile = ${tileExpression}
      if (tile === null || tile === undefined) return false
      const actions = [...overlay.querySelectorAll('button')]
      const removeButton = ${removeExpression}
      if (${hasTileRemove ? 'removeButton === null' : 'actions.length < 2'}) return false
      const nodes = ${nodeListExpression}
      const tileRect = tile.getBoundingClientRect()
      const rects = nodes.map((node) => node.getBoundingClientRect())
      const contentsFit = nodes.every((node) => node.scrollWidth <= node.clientWidth + 0.5)
      const contained = rects.every((rect) => {
        return rect.width > 0 && rect.height > 0 &&
          rect.left >= tileRect.left - 0.5 && rect.top >= tileRect.top - 0.5 &&
          rect.right <= tileRect.right + 0.5 && rect.bottom <= tileRect.bottom + 0.5
      })
      const overlap = rects.some((rect, index) => {
        return rects.slice(index + 1).some((other) => {
          return rect.left < other.right - 0.5 && rect.right > other.left + 0.5 &&
            rect.top < other.bottom - 0.5 && rect.bottom > other.top + 0.5
        })
      })
      const box = overlay.getBoundingClientRect()
      const insideOverlay = [title, ...actions].every((node) => {
        const rect = node.getBoundingClientRect()
        return rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
          rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5
      })
      return contentsFit && contained && !overlap && insideOverlay
    })()`,
    WAIT_MS,
    `the ${label} tile title and actions to fit inside the tile`,
  )
}

async function pickFolderFile(driver, folderName, fileName) {
  await waitPicker(driver)
  await driver.waitFor(
    `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folderName)})`,
    WAIT_MS,
    'the folder tab',
  )
  await pickerTab(driver, folderName)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label=${JSON.stringify(`Select ${fileName}`)}]')`,
    WAIT_MS,
    `the folder tile ${fileName}`,
  )
  await driver.clickLabel(`Select ${fileName}`)
}

async function closePickerIfOpen(driver) {
  const isOpen = await driver.evaluate(`window.__e2e.exists('[aria-label="Close picker"]')`)

  if (!isOpen) {
    return
  }

  await driver.clickLabel('Close picker')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Close picker"]')`,
    WAIT_MS,
    'the picker to close',
  )
}

async function waitImageRefs(driver, count) {
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === ${String(count)}`,
    WAIT_MS,
    `${String(count)} image references`,
  )
}

async function waitCompletedImage(server, prompt) {
  const deadline = Date.now() + COMPLETE_MS

  while (Date.now() < deadline) {
    const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

    if (result.items.some((item) => item.status === 'completed')) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })
  }

  throw new Error('The mock image generation did not complete')
}

async function missingReferenceCase(context) {
  const { driver, server } = context
  const prompt = `e2e missing reference ${String(Date.now())}`
  const folderDir = path.join(server.storageRoot, 'e2e-missing-reference')
  const file = path.join(folderDir, 'missing.png')

  await fs.mkdir(folderDir, { recursive: true })
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), file)
  const folder = await connectFolder(server, folderDir)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the image prompt bar',
    )
    await setPrompt(driver, prompt)
    await openImagePicker(driver)
    await driver.waitFor(
      `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folder.name)})`,
      WAIT_MS,
      'the folder tab',
    )
    await pickerTab(driver, folder.name)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Select missing.png"]')`,
      WAIT_MS,
      'the folder tile',
    )
    await driver.clickLabel('Select missing.png')
    await waitImageRefs(driver, 1)
    await driver.clickLabel('Close picker')
    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Close picker"]')`,
      WAIT_MS,
      'the picker to close',
    )

    await fs.rm(file)
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the reloaded image prompt bar',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references]').some((node) => node.innerText.includes('File missing'))`,
      WAIT_MS,
      'the missing reference tile',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] button').some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the Relink action',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] button').some((button) => button.innerText.trim() === 'Remove')`,
      WAIT_MS,
      'the Remove action',
    )
    await waitBrokenTileFit(driver, '[data-image-references]', 'image missing reference')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar] [data-error-indicator]')`,
      WAIT_MS,
      'the Generate error indicator',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === true`,
      WAIT_MS,
      'the blocked Generate button',
    )
    await driver.click('[data-image-prompt-bar] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(ERROR_TEXT)})`,
      WAIT_MS,
      'the missing reference reason',
    )

    const before = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

    if (before.items.length !== 0) {
      throw new Error(`A blocked draft created ${String(before.items.length)} history items`)
    }

    await captureDpr2(context, driver, 'r51-submit-error-blocked')

    const removed = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-image-references] button').find((item) => {
        return item.innerText.trim() === 'Remove'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!removed) {
      throw new Error('No Remove action on the missing reference tile')
    }

    await waitImageRefs(driver, 0)
    await driver.waitFor(
      `!window.__e2e.exists('[data-image-prompt-bar] [data-error-indicator]')`,
      WAIT_MS,
      'the cleared Generate error',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
      WAIT_MS,
      'the enabled Generate button',
    )

    await driver.click('[data-image-prompt-bar] [data-demo-model-trigger="image"]')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Search models"]')`,
      WAIT_MS,
      'the image model picker',
    )
    const selected = await driver.evaluate(`(() => {
      const row = window.__e2e.all('button').find((button) => {
        return button.innerText.trim().startsWith('Seedream 5 Flash')
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!selected) {
      throw new Error('No Seedream 5 Flash model row')
    }

    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Search models"]')`,
      WAIT_MS,
      'the model picker to close',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
      WAIT_MS,
      'the enabled Generate button on the new model',
    )
    await driver.click('[data-image-prompt-bar] [data-landmark="generate-action"] button')
    await waitCompletedImage(server, prompt)
    await captureDpr2(context, driver, 'r51-submit-error-complete')
    console.log(`# r51-submit-error ${String(context.width)} blocked, cleared and generated`)
  } finally {
    await fs.rmdir(folderDir).catch(() => {})
    await server.api(`/api/folders/${folder.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

async function missingVideoTilesCase(context) {
  const { driver, server } = context
  const folderDir = path.join(server.storageRoot, 'e2e-missing-video-tiles')
  const refFile = path.join(folderDir, 'missing-ref.png')
  const frameFile = path.join(folderDir, 'missing-frame.png')

  await fs.mkdir(folderDir, { recursive: true })
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), refFile)
  await fs.copyFile(new URL('../../fixtures/media/sample.png', import.meta.url), frameFile)
  const folder = await connectFolder(server, folderDir)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.videoDraft])
    await gotoTab(driver, 'Video')
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the generator panel',
    )
    await driver.clickText('Frames')
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel] [aria-label="Start frame"]')`,
      WAIT_MS,
      'the start frame slot',
    )
    await driver.clickLabel('Start frame')
    await pickFolderFile(driver, folder.name, 'missing-frame.png')
    await driver.waitFor(
      `window.__e2e.exists('[data-frame-slot-trigger] [aria-label="Preview start frame"]')`,
      WAIT_MS,
      'the start frame preview',
    )
    await closePickerIfOpen(driver)

    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box]')`,
      WAIT_MS,
      'the references tab',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-landmark="references-empty"]')`,
      WAIT_MS,
      'the empty references picker button',
    )
    await driver.click('[data-landmark="references-empty"]')
    await pickFolderFile(driver, folder.name, 'missing-ref.png')
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-reference-id]').length === 1`,
      WAIT_MS,
      'one video reference',
    )
    await closePickerIfOpen(driver)

    await fs.rm(refFile)
    await fs.rm(frameFile)
    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the reloaded generator panel',
    )

    const hasReferences = await driver.evaluate(`window.__e2e.exists('[data-references-box]')`)

    if (!hasReferences) {
      await driver.clickText('References')
      await driver.waitFor(
        `window.__e2e.exists('[data-references-box]')`,
        WAIT_MS,
        'the references tab after reload',
      )
    }

    await driver.waitFor(
      `(() => {
        const box = document.querySelector('[data-references-box]')
        return box !== null && box.innerText.includes('File missing')
      })()`,
      WAIT_MS,
      'the missing video reference tile',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-broken-overlay] button').some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the video reference Relink action',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-references-box] [data-broken-overlay] button').some((button) => button.innerText.trim() === 'Remove')`,
      WAIT_MS,
      'the video reference Remove action',
    )
    await waitBrokenTileFit(driver, '[data-references-box]', 'video missing reference')
    await captureDpr2(context, driver, 'r51-submit-error-video-reference')

    await driver.clickText('Frames')
    await driver.waitFor(
      `(() => {
        const slots = [...document.querySelectorAll('[data-frame-slot-trigger]')]
        return slots.length > 0 && slots[0].innerText.includes('File missing')
      })()`,
      WAIT_MS,
      'the missing start frame slot',
    )
    await driver.waitFor(
      `document.querySelector('[data-frame-slot-trigger] button[aria-label^="Remove"]') !== null`,
      WAIT_MS,
      'the missing frame Remove action',
    )
    await driver.waitFor(
      `[...document.querySelectorAll('[data-frame-slot-trigger] [data-broken-overlay] button')].some((button) => button.innerText.trim() === 'Relink')`,
      WAIT_MS,
      'the missing frame Relink action',
    )
    await waitBrokenTileFit(driver, '[data-frame-slot-trigger]', 'video missing frame slot', true)
    await captureDpr2(context, driver, 'r51-submit-error-video-frame')
    console.log(`# r51-submit-error-video ${String(context.width)} missing reference and frame`)
  } finally {
    await fs.rmdir(folderDir).catch(() => {})
    await server.api(`/api/folders/${folder.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/shared/**',
  'src/core/validation/**',
  'src/core/provider-errors/**',
  'src/lib/submit-error.ts',
  'src/lib/use-uploads-refresh.ts',
]

export const submitErrorCases = [
  {
    name: 'submit-error/missing-reference',
    run: missingReferenceCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'submit-error/missing-video-tiles',
    run: missingVideoTilesCase,
    needsSeed: false,
    fresh: true,
  },
]
