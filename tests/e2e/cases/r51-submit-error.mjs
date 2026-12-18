import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, openImagePicker, pickerTab, resetLocal, setPrompt } from '../lib/dom.mjs'
import { connectFolder } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const COMPLETE_MS = 60_000
const ERROR_TEXT = 'Reference 1 is missing. Relink or remove it.'

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  const shot = await driver.captureScreenshot(`${name}-${String(context.width)}`)
  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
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
]
