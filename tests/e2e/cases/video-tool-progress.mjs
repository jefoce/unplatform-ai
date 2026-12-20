import sharp from 'sharp'

import {
  clickLabelPrefix,
  clickWhenReady,
  gotoTab,
  openApp,
  pickerTab,
  waitPicker,
} from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 120_000

const IMAGE = await sharp({
  create: { width: 16, height: 16, channels: 3, background: { r: 32, g: 128, b: 64 } },
})
  .png()
  .toBuffer()

async function uploadImage(server, name) {
  const form = new FormData()

  form.append('file', new Blob([IMAGE], { type: 'image/png' }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }

  const items = await response.json()

  return items[0]
}

async function startVideoUpscale(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e tool progress video ${String(Date.now())}`, {
    resolution: '480p',
  })

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.click('[data-generator-panel] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
  await driver.click('[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool mode',
  )
  await driver.click('[data-video-tool-mode] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Video generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label^="Use "]').length > 0`,
    WAIT_MS,
    'a video generation tile',
  )
  await clickWhenReady(driver, '[aria-label^="Use "]')
  await driver.waitFor(
    `document.querySelector('[data-video-tool-mode] [data-tool-bar-primary]')?.disabled === false`,
    WAIT_MS,
    'the tool button ready',
  )
  await driver.click('[data-video-tool-mode] [data-tool-bar-primary]')

  return record
}

async function startImageUpscale(context) {
  const { driver, server } = context
  const upload = await uploadImage(server, `e2e tool progress image ${String(Date.now())}.png`)

  await gotoTab(driver, 'Image')
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the Tools group')
  await driver.click('[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )
  await driver.click('[data-image-prompt-bar] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`[aria-label*="${upload.originalName}"]`)})`,
    WAIT_MS,
    'the uploaded input',
  )
  await clickLabelPrefix(driver, upload.originalName)
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.disabled === false`,
    WAIT_MS,
    'the tool button ready',
  )
  await driver.click('[data-image-prompt-bar] [data-tool-bar-primary]')
}

async function assertJobsPopoverNearTrigger(driver) {
  const geometry = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    const popover = window.__e2e.all('[data-jobs-popover]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined || popover === undefined) return null
    const triggerRect = trigger.getBoundingClientRect()
    const popoverRect = popover.getBoundingClientRect()
    return {
      triggerLeft: triggerRect.left,
      triggerRight: triggerRect.right,
      popoverLeft: popoverRect.left,
      popoverRight: popoverRect.right,
    }
  })()`)

  if (geometry === null) {
    throw new Error('No visible jobs trigger or popover')
  }

  if (Math.abs(geometry.popoverRight - geometry.triggerRight) > 24) {
    throw new Error(
      `The jobs popover right edge ${String(geometry.popoverRight)} is not within 24px of the trigger right edge ${String(geometry.triggerRight)}`,
    )
  }

  if (geometry.popoverLeft <= geometry.triggerLeft - 420 || geometry.popoverLeft <= 0) {
    throw new Error(
      `The jobs popover left edge ${String(geometry.popoverLeft)} sits away from the trigger left edge ${String(geometry.triggerLeft)}`,
    )
  }
}

async function openJobs(driver) {
  await driver.waitFor(
    `window.__e2e.all('[data-jobs-trigger]').some((node) => node.getClientRects().length > 0)`,
    WAIT_MS,
    'the visible jobs trigger',
  )

  const clicked = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No visible jobs trigger')
  }

  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
  await assertJobsPopoverNearTrigger(driver)
}

async function slowVideoRun(context) {
  const { driver, server } = context
  const record = await startVideoUpscale(context)

  try {
    await driver.waitFor(
      `(() => {
        const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
        return trigger !== undefined && Number(trigger.innerText.trim().split('\\n')[0]) >= 1
      })()`,
      WAIT_MS,
      'the jobs counter',
    )

    await openJobs(driver)
    await driver.waitFor(
      `[...document.querySelectorAll('[data-job-row]')].some((row) => /\\d+%/.test(row.innerText))`,
      WAIT_MS,
      'a running tool percent',
    )
    await driver.pressKey('Escape')

    await startImageUpscale(context)
    await openJobs(driver)
    await driver.waitFor(
      `[...document.querySelectorAll('[data-job-row]')].some((row) => {
        return row.innerText.includes('Waiting for Upscale')
      })`,
      WAIT_MS,
      'the waiting reason',
    )

    console.log(`# screenshot ${await driver.captureScreenshot('video-tool-progress')}`)
  } finally {
    await driver.pressKey('Escape').catch(() => null)
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/server/tools/video/**',
  'src/core/progress.ts',
  'src/features/history/list/**',
  'src/features/tools/**',
]

export const videoToolProgressCases = [
  {
    name: 'video-tool-progress/slow-run',
    run: slowVideoRun,
    serverEnv: { VIDEO_TOOL_MOCK: '1', UPSCALE_MOCK: '1', E2E_TOOL_FRAME_HOLD_MS: '600' },
  },
]
