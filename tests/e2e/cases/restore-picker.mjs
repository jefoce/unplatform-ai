import fs from 'node:fs/promises'

import { gotoTab, openApp, pickerTab, waitForLabel, waitPicker } from '../lib/dom.mjs'

const WAIT_MS = 60_000
const POLL_MS = 200
const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const TERMINAL = new Set(['completed', 'failed', 'cancelled'])
const PACK_ENDPOINTS = ['mock-ready', 'mock-stale', 'mock-invalid', 'mock-unreachable']

const IMAGE_CHOICES = [
  { pick: 'SeedVR2 Detail Restore', engine: 'custom', kind: 'faces', hasBadge: true },
  { pick: 'Faces', engine: 'builtin', kind: 'faces', hasBadge: false },
  { pick: 'Denoise', engine: 'builtin', kind: 'denoise', hasBadge: false },
  { pick: 'Colorize', engine: 'builtin', kind: 'colorize', hasBadge: false },
]
const VIDEO_CHOICES = IMAGE_CHOICES.slice(1)

function sleep(ms) {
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
    throw new Error(`Upload ${name}: ${String(response.status)}`)
  }

  const items = await response.json()
  return items[0]
}

async function setReachability(server, reachableId) {
  for (const id of PACK_ENDPOINTS) {
    await server.api('/api/dev/custom-mock/reachable', {
      method: 'POST',
      body: JSON.stringify({ id, isReachable: id === reachableId, isChecking: false }),
    })
  }
}

async function installToolCapture(driver) {
  await driver.evaluate(`(() => {
    window.__restorePickerPosts = []
    window.__restorePickerErrors = []
    const original = window.fetch
    window.fetch = async function (...args) {
      const response = await original.apply(this, args)
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const path = new URL(url, window.location.href).pathname
      const method = (args[1]?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method === 'POST' && path === '/api/tools') {
        response.clone().text().then((text) => {
          if (response.ok) {
            window.__restorePickerPosts.push(JSON.parse(text))
            return
          }
          window.__restorePickerErrors.push({ status: response.status, body: text })
        }).catch(() => {})
      }
      return response
    }
    return true
  })()`)
}

async function waitToolDone(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    let record = null

    try {
      record = await server.api(`/api/tools/${id}`)
    } catch (error) {
      if (error instanceof Error && error.message.includes(': 404 ')) {
        return
      }
      throw error
    }

    if (TERMINAL.has(record.status)) {
      return
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Tool ${id} did not finish`)
}

async function waitToolPost(driver, server, from) {
  const deadline = Date.now() + 15_000

  while (Date.now() < deadline) {
    const failure = await driver.evaluate('window.__restorePickerErrors[0] ?? null')

    if (failure !== null) {
      throw new Error(`POST /api/tools failed: ${failure.status} ${failure.body}`)
    }

    const posts = await driver.evaluate('window.__restorePickerPosts')

    if (posts.length > from) {
      const body = posts[from]
      await waitToolDone(server, body.id)
      return body
    }

    await sleep(100)
  }

  throw new Error('No /api/tools request reached the server')
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function clickText(driver, text) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all('button, [role="radio"], [role="menuitem"], [role="option"]').find((entry) => {
        const lines = (entry.innerText ?? '').split('\\n').map((line) => line.trim())
        return entry.getClientRects().length > 0 && lines.includes(${JSON.stringify(text)})
      })
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `the ${text} option`,
  )
}

async function attachUpload(driver, rootSelector, upload) {
  await clickVisible(driver, `${rootSelector} [data-tool-bar-input]`)
  await waitPicker(driver)
  await pickerTab(driver, 'Uploads')
  await waitForLabel(driver, upload.originalName, WAIT_MS)
  await driver.clickLabel(upload.originalName)
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-bar-input-title]')`,
    WAIT_MS,
    'the upload input',
  )
}

async function enterImageRestore(driver, upload) {
  await gotoTab(driver, 'Image')
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="restore"]')`,
    WAIT_MS,
    'the restore picker row',
  )
  await clickVisible(driver, '[data-tool-picker-row="restore"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="restore"]')`,
    WAIT_MS,
    'the restore bar mode',
  )
  await attachUpload(driver, '[data-image-prompt-bar]', upload)
}

async function enterVideoRestore(driver, upload) {
  await gotoTab(driver, 'Video')
  const opened = await driver.evaluate(`(() => {
    const chip = [...document.querySelectorAll('[data-demo-model-trigger="video"]')].find((node) => node.getClientRects().length > 0)
    if (chip === undefined) return false
    chip.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('No video generation model chip')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="restore"]')`,
    WAIT_MS,
    'the video restore picker row',
  )
  await clickVisible(driver, '[data-tool-picker-row="restore"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video restore mode',
  )
  await attachUpload(driver, '[data-video-tool-mode]', upload)
}

async function assertOnePicker(driver, rootSelector) {
  const modeButtons = await driver.evaluate(`(() => {
    return [...document.querySelectorAll(${JSON.stringify(`${rootSelector} button[aria-label]`)})].filter((node) => {
      return node.getClientRects().length > 0 && (node.getAttribute('aria-label') ?? '').startsWith('Restore:')
    }).length
  })()`)

  if (modeButtons !== 0) {
    throw new Error(`Found ${String(modeButtons)} separate Restore mode chips in ${rootSelector}`)
  }
}

async function openPicker(driver, rootSelector) {
  await clickVisible(driver, `${rootSelector} [aria-label="Tool model"]`)
  await driver.waitFor(
    `window.__e2e.all('[data-model-option]').some((node) => node.getClientRects().length > 0)`,
    WAIT_MS,
    'the restore picker rows',
  )

  const text = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[role="radiogroup"] > p, [data-model-option]')].filter((node) => {
      return node.getClientRects().length > 0
    }).map((node) => {
      return {
        text: (node.innerText ?? '').trim(),
        badge: node.querySelector('[data-endpoint-badge]')?.textContent?.trim() ?? null,
      }
    })
  })()`)

  return text
}

async function runChoices(params) {
  const { context, rootSelector, runSelector, choices, hasComfy } = params
  const { driver, server } = context
  let expectedTotal = choices.length
  let didCapture = false

  for (const choice of choices) {
    const rows = await openPicker(driver, rootSelector)

    for (const heading of hasComfy ? ['Built in', 'ComfyUI'] : ['Built in']) {
      if (!rows.some((row) => row.text === heading)) {
        throw new Error(
          `The restore picker has no ${heading} heading at ${rootSelector}: ${JSON.stringify(rows)}`,
        )
      }
    }

    if (hasComfy && !didCapture) {
      await assertOnePicker(driver, rootSelector)

      for (const required of choices) {
        if (!rows.some((entry) => entry.text.split('\n').includes(required.pick))) {
          throw new Error(
            `The restore picker proof is missing ${required.pick}: ${JSON.stringify(rows)}`,
          )
        }
      }

      console.log(`# screenshot ${await driver.captureScreenshot('restore-picker')}`)
      didCapture = true
    }

    const row = rows.find((entry) => {
      return entry.text.split('\n').includes(choice.pick)
    })

    if (row === undefined) {
      throw new Error(
        `The restore picker has no ${choice.pick} row at ${rootSelector}: ${JSON.stringify(rows)}`,
      )
    }

    if (choice.hasBadge && row.badge === null) {
      throw new Error(`The ${choice.pick} row shows no endpoint badge`)
    }

    await clickText(driver, choice.pick)
    await driver.waitFor(
      `!window.__e2e.all('[data-model-option]').some((node) => node.getClientRects().length > 0)`,
      WAIT_MS,
      'the restore picker to close',
    )

    const from = await driver.evaluate('window.__restorePickerPosts.length')
    await clickVisible(driver, runSelector)
    const body = await waitToolPost(driver, server, from)

    if (body.engine !== choice.engine) {
      throw new Error(`${choice.pick} sent engine ${String(body.engine)}, want ${choice.engine}`)
    }

    if (body.inputs?.kind !== choice.kind) {
      throw new Error(
        `${choice.pick} sent kind ${JSON.stringify(body.inputs?.kind)}, want ${choice.kind}`,
      )
    }

    if (choice.engine === 'custom' && body.binding?.endpointId !== 'mock-ready') {
      throw new Error(
        `${choice.pick} sent endpoint ${String(body.binding?.endpointId)}, want mock-ready`,
      )
    }

    if (choice.engine === 'builtin' && body.binding !== undefined) {
      throw new Error(`${choice.pick} sent a custom binding ${JSON.stringify(body.binding)}`)
    }

    expectedTotal -= 1
  }

  if (expectedTotal !== 0) {
    throw new Error('Not every restore choice ran')
  }
}

async function restorePickerCase(context) {
  const { driver, server, width } = context
  const imageUpload = await uploadFile({
    server,
    name: 'restore-picker.png',
    type: 'image/png',
    bytes: IMAGE,
  })
  const videoUpload = await uploadFile({
    server,
    name: 'restore-picker.mp4',
    type: 'video/mp4',
    bytes: VIDEO,
  })

  try {
    await setReachability(server, 'mock-ready')
    await openApp(context)
    await installToolCapture(driver)

    await enterImageRestore(driver, imageUpload)
    await assertOnePicker(driver, '[data-image-prompt-bar]')
    await runChoices({
      context,
      rootSelector: '[data-image-prompt-bar]',
      runSelector: '[data-image-prompt-bar] [data-tool-bar-primary]',
      choices: IMAGE_CHOICES,
      hasComfy: true,
    })

    await enterVideoRestore(driver, videoUpload)
    await assertOnePicker(driver, '[data-video-tool-settings]')
    await runChoices({
      context,
      rootSelector: '[data-video-tool-settings]',
      runSelector: '[data-video-tool-mode] [data-tool-bar-primary]',
      choices: VIDEO_CHOICES,
      hasComfy: false,
    })

    await gotoTab(driver, 'Image')
    console.log(`restore picker ${String(width)} ok`)
  } finally {
    await server.api('/api/dev/custom-mock/reset', { method: 'POST' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/generator/**']

export const restorePickerCases = [
  {
    name: 'tools/restore-picker',
    run: restorePickerCase,
  },
]
