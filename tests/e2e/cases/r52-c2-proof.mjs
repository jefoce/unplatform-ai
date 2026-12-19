import fs from 'node:fs/promises'

import { gotoTab, openApp, openImagePicker, setPrompt } from '../lib/dom.mjs'

const WAIT_MS = 15_000
const PROOF_SUFFIX = process.env.R52_PROOF_SUFFIX?.trim() || 'before'
const SAMPLE_IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))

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
  const { driver, server, width } = context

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
  await clickDialogButton(driver, 'Delete upload?', 'Cancel')
  await waitForNoDialog(driver, 'Delete upload?')
  await driver.clickLabel('Close picker')
}

export const widths = [1440]

export const globs = [
  'src/ui/confirm.ts',
  'src/ui/ConfirmDialog.tsx',
  'src/features/history/actions/**',
  'src/features/media-picker/uploads/**',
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
]
