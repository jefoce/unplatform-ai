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

const WAIT_MS = 30_000
const IMAGE = await sharp({
  create: { width: 16, height: 16, channels: 3, background: { r: 40, g: 96, b: 192 } },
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

/**
 * A tool run queued from the Image prompt field shows in the jobs counter.
 */
async function clickVisibleJobsTrigger(driver) {
  const clicked = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No visible jobs trigger')
  }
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

async function imagePromptToolJob(context) {
  const { driver, server } = context
  const upload = await uploadImage(server, `jobs-image-${String(Date.now())}.png`)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')

    await driver.click('[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row]')`,
      WAIT_MS,
      'the Tools group',
    )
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
      `document.querySelector('[data-tool-bar-primary]')?.disabled === false`,
      WAIT_MS,
      'the tool button ready',
    )

    await driver.click('[data-tool-bar-primary]')

    await driver.waitFor(
      `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
        return node.innerText.includes('Upscale queued')
      })`,
      WAIT_MS,
      'the queued toast',
    )

    await driver.waitFor(
      `(() => {
        const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
        const label = trigger?.getAttribute('aria-label') ?? ''
        return Number(label.split(' ')[0]) >= 1
      })()`,
      WAIT_MS,
      'the jobs counter',
    )

    await clickVisibleJobsTrigger(driver)
    await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
    await assertJobsPopoverNearTrigger(driver)

    const rows = await driver.evaluate(
      `[...document.querySelectorAll('[data-job-row] .text-xs.truncate')].map((title) => title.innerText.trim())`,
    )

    if (!rows.includes('Upscale')) {
      throw new Error(`The jobs popover lists ${rows.join(', ') || 'nothing'}`)
    }

    console.log(`# screenshot ${await driver.captureScreenshot('jobs-image-prompt-tool')}`)
  } finally {
    await driver.pressKey('Escape').catch(() => null)
  }
}

async function videoPromptToolJob(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e jobs video ${String(Date.now())}`, {
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')

    await driver.click('[data-generator-panel] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row]')`,
      WAIT_MS,
      'the Tools group',
    )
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
    await driver.waitFor(
      `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
        return node.innerText.includes('Upscale queued')
      })`,
      WAIT_MS,
      'the queued toast',
    )

    await driver.waitFor(
      `(() => {
        const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
        return trigger !== undefined && Number(trigger.innerText.trim().split('\\n')[0]) >= 1
      })()`,
      WAIT_MS,
      'the jobs counter',
    )

    await clickVisibleJobsTrigger(driver)
    await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
    await assertJobsPopoverNearTrigger(driver)

    const rows = await driver.evaluate(
      `[...document.querySelectorAll('[data-job-row] span.truncate')].map((title) => title.innerText.trim())`,
    )

    if (!rows.includes('Upscale')) {
      throw new Error(`The jobs popover lists ${rows.join(', ') || 'nothing'}`)
    }
  } finally {
    await driver.pressKey('Escape').catch(() => null)
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function jobsButtonAndPopover(context) {
  const { driver, server } = context

  await seedVideo(server, `e2e jobs ${String(Date.now())}`, { resolution: '480p' })
  await openApp(context)
  await driver.waitFor(`window.__e2e.exists('[data-jobs-trigger]')`, 15_000, 'the jobs button')

  await gotoTab(driver, 'Image')

  if (
    !(await driver.evaluate(
      `window.__e2e.all('[data-jobs-trigger]').some((node) => node.getClientRects().length > 0)`,
    ))
  ) {
    throw new Error('The image tab has no jobs button')
  }

  await gotoTab(driver, 'Video')

  const hasRing = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    return trigger !== undefined && trigger.querySelector('svg') !== null
  })()`)

  if (!hasRing) {
    throw new Error('The jobs button has no ring')
  }

  await clickVisibleJobsTrigger(driver)
  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, 10_000, 'the jobs popover')
  await assertJobsPopoverNearTrigger(driver)

  const groups = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-jobs-group]')].map((node) => {
      return node.getAttribute('data-jobs-group')
    })
  })()`)

  if (groups.includes('finished')) {
    throw new Error(`Finished job group is still shown: ${groups.join(',')}`)
  }

  console.log(`# screenshot ${await driver.captureScreenshot('jobs-button-and-popover')}`)
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/list/**',
  'src/features/tools/**',
  'src/ui/ProgressRing.tsx',
]

export const jobsCases = [
  {
    name: 'jobs/button-and-popover',
    run: jobsButtonAndPopover,
  },
  {
    name: 'jobs/image-prompt-tool',
    run: imagePromptToolJob,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000', UPSCALE_MOCK: '1' },
  },
  {
    name: 'jobs/video-prompt-tool',
    run: videoPromptToolJob,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000', UPSCALE_MOCK: '1' },
  },
]
