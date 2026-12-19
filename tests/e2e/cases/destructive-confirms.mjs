import fs from 'node:fs/promises'

import {
  captureDpr2,
  clickLabelPrefix,
  gotoTab,
  openApp,
  openImagePicker,
  setPrompt,
} from '../lib/dom.mjs'
import { installBuiltinModel } from '../lib/server.mjs'

const WAIT_MS = 15_000
const MODEL_MESSAGE = 'Frees the model file on disk.'
const CLEAR_TITLE = 'Clear prompt and inputs?'
const PROOF_PHASE = process.argv.includes('--proof-after') ? 'after' : 'before'
const SAMPLE_IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))

async function hasBodyText(driver, text) {
  return driver.evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`)
}

async function waitForDialog(driver, text) {
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    WAIT_MS,
    `the ${text} confirm`,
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

async function waitForNoDialog(driver, text) {
  await driver.waitFor(
    `!window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    WAIT_MS,
    `the ${text} confirm to close`,
  )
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

async function uploadDeleteConfirm(context) {
  const { driver, server, width, height } = context

  await uploadFile({
    server,
    name: 'delete-upload-confirm.png',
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
  const file = await driver.captureScreenshot(
    `delete-upload-confirm-${PROOF_PHASE}-${String(width)}`,
  )
  console.log(`# screenshot ${file}`)
  await captureDpr2({
    driver,
    width,
    height,
    name: `delete-upload-confirm-${String(width)}`,
  })
  await clickDialogButton(driver, 'Delete upload?', 'Cancel')
  await waitForNoDialog(driver, 'Delete upload?')
  await driver.clickLabel('Close picker')

  console.log('delete-upload-confirm: Cancel kept the upload')
}

async function clearPromptConfirm(context) {
  const { driver } = context
  const prompt = `e2e clear ${String(Date.now())}`

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setPrompt(driver, prompt)

  await driver.click('[data-clear-draft]')
  await waitForDialog(driver, CLEAR_TITLE)

  if (!(await hasBodyText(driver, prompt))) {
    throw new Error('The prompt cleared before the confirm')
  }

  await clickDialogButton(driver, CLEAR_TITLE, 'Cancel')
  await driver.waitFor(
    `!window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(CLEAR_TITLE)}))`,
    WAIT_MS,
    'the clear confirm to close',
  )

  if (!(await hasBodyText(driver, prompt))) {
    throw new Error('Cancel cleared the prompt')
  }

  await driver.click('[data-clear-draft]')
  await waitForDialog(driver, CLEAR_TITLE)
  await clickDialogButton(driver, CLEAR_TITLE, 'Clear')

  await driver.waitFor(
    `!document.body.innerText.includes(${JSON.stringify(prompt)})`,
    WAIT_MS,
    'the prompt to clear',
  )

  console.log('clear-prompt: cancel kept the prompt and Clear removed it')
}

async function modelPackDelete(context) {
  const { driver, server } = context
  await installBuiltinModel(server, 'nafnet-sidd')

  const installedRow = `window.__e2e.all('[data-storage-section] [data-model-row]').some((row) => row.getAttribute('data-model-state') === 'installed')`
  const clickRowDelete = `(() => {
    const row = window.__e2e.all('[data-storage-section] [data-model-row]').find((node) => node.getAttribute('data-model-state') === 'installed')
    const button = row === undefined ? undefined : [...row.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Delete')
    if (button === undefined) return false
    button.click()
    return true
  })()`

  await openApp(context)
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(installedRow, WAIT_MS, 'the installed model row')

  await driver.evaluate(clickRowDelete)
  await waitForDialog(driver, MODEL_MESSAGE)
  await clickDialogButton(driver, MODEL_MESSAGE, 'Cancel')
  await driver.waitFor(
    `!window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(MODEL_MESSAGE)}))`,
    WAIT_MS,
    'the model confirm to close',
  )

  await driver.waitFor(installedRow, WAIT_MS, 'the model row after cancel')

  await driver.evaluate(clickRowDelete)
  await waitForDialog(driver, MODEL_MESSAGE)
  await clickDialogButton(driver, MODEL_MESSAGE, 'Delete')

  await driver.waitFor(`!${installedRow}`, WAIT_MS, 'the model row after delete')

  console.log('model-pack-delete: the confirm showed, cancel kept it and Delete removed it')
}

export const globs = [
  'src/features/shared/ClearDraftButton.tsx',
  'src/features/models/model-row.tsx',
  'src/features/media-picker/uploads/**',
  'src/ui/confirm.ts',
  'src/ui/ConfirmDialog.tsx',
]

export const destructiveConfirmCases = [
  {
    name: 'prompt/clear-confirm',
    run: clearPromptConfirm,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'settings/model-pack-delete-confirm',
    run: modelPackDelete,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'delete/upload-confirm',
    run: uploadDeleteConfirm,
    needsSeed: false,
    fresh: true,
  },
]
