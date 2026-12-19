import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  captureDpr2,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const EDITOR = '[data-mask-actions]'
const CANVAS = '[data-mask-canvas]'
const CANVAS_PIXELS = '[data-mask-canvas] canvas[aria-label="Mask canvas"]'
const SUBMIT = '[data-clean-up-submit]'

export function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function version(params) {
  const { id, parentId, label, file, width, height } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

export async function seedStack(server, options = {}) {
  const { label = 'Upscale 2x', toolId = 'upscale', isFullMask = false } = options
  const record = await seedImage(server, `e2e clean up ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const rootId = randomUUID()
  const editedId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const editedFile = `${editedId}.png`

  await fs.mkdir(dir, { recursive: true })

  await sharp({
    create: {
      width: output.width,
      height: output.height,
      channels: 3,
      background: { r: 40, g: 70, b: 110 },
    },
  })
    .png()
    .toFile(path.join(dir, editedFile))

  const stack = {
    recordId: record.id,
    coverId: editedId,
    versions: [
      version({
        id: rootId,
        parentId: null,
        label: 'Original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
      }),
      {
        ...version({
          id: editedId,
          parentId: rootId,
          label,
          file: `edits/${record.id}/${editedFile}`,
          width: output.width,
          height: output.height,
        }),
        toolId,
      },
    ],
  }

  if (isFullMask) {
    const maskFile = `${randomUUID()}.png`

    await sharp({
      create: {
        width: output.width,
        height: output.height,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .png()
      .toFile(path.join(dir, maskFile))

    stack.versions[1].masks = [`edits/${record.id}/${maskFile}`]
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))

  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: editedId }),
  })

  return { record, output, editedId, rootId }
}

export async function openCleanUp(context) {
  const { driver } = context

  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await driver.evaluate(`(() => {
    const button = document.querySelector('[role="dialog"] [aria-label="Tools"]')
    if (button !== null) button.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Clean up')`,
    WAIT_MS,
    'the clean up menu item',
  )

  const selected = await driver.evaluate(`(() => {
    const items = window.__e2e.all('[role="menuitem"]').filter((node) => {
      return node.innerText.trim() === 'Clean up'
    })
    const item = items.find((node) => {
      const rect = node.getBoundingClientRect()
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return top !== null && top.closest('[role="menuitem"]') === node
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('The Tools menu has no clean up item')
  }

  await driver.captureScreenshot('C3-clean-up-before')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(EDITOR)})`, WAIT_MS, 'the editor')
}

export async function paint(driver) {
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

export async function waitForVersion(server, recordId, expectedCount) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`)
    const versions = stack.versions ?? []

    if (versions.length >= expectedCount) {
      return stack
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 400)
    })
  }

  throw new Error('The clean up run created no version')
}

async function cleanUpCase(context) {
  const { driver, server } = context
  const seeded = await seedStack(server)
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await openCleanUp(context)
    await driver.captureScreenshot('C3-clean-up-before')

    const disabledBefore = await driver.evaluate(
      `document.querySelector(${JSON.stringify(SUBMIT)})?.disabled ?? null`,
    )

    if (disabledBefore !== true) {
      throw new Error('Clean up is enabled before the mask is painted')
    }

    await paint(driver)

    await driver.waitFor(
      `document.querySelector('[data-clean-up-editor]')?.dataset.cleanUpResult === 'true'`,
      WAIT_MS,
      'the clean up preview result',
    )

    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-clean-up-editor] img[src*="/api/tools/clean-up/preview"]')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the preview image to load',
    )

    const enabledAfter = await driver.evaluate(
      `document.querySelector(${JSON.stringify(SUBMIT)})?.disabled ?? null`,
    )

    if (enabledAfter !== false) {
      throw new Error('Clean up is not enabled after the preview result')
    }

    await driver.captureScreenshot('b2-clean-up')
    await driver.mouseClick(SUBMIT)

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      WAIT_MS,
      'the editor to close on success',
    )

    const stack = await waitForVersion(server, seeded.record.id, 3)
    const created = stack.versions[stack.versions.length - 1]

    await driver.captureScreenshot('b2-clean-up-after')

    if (created.parentId !== seeded.editedId) {
      throw new Error(`The new version parent is ${String(created.parentId)}`)
    }

    if (!created.label.includes('Clean up')) {
      throw new Error(`The new version label is ${created.label}`)
    }

    if (created.width !== seeded.output.width || created.height !== seeded.output.height) {
      throw new Error('The new version changed size')
    }

    console.log(
      `  clean up created ${created.label} ${String(created.width)}x${String(created.height)} parent ${String(created.parentId)}`,
    )
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function runSegment(driver) {
  await driver.evaluate(`(() => {
    const button = document.querySelector('[data-mask-segment] [aria-label="Segment"]')
    if (button !== null) button.click()
  })()`)

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The clean up canvas has no rect')
  }

  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const failed = await driver.evaluate(
      `document.body.innerText.includes('Saved image not found')`,
    )

    if (failed === true) {
      throw new Error('Segment could not read the saved image')
    }

    // The submit enables only after the debounced clean up preview resolves, so
    // wait on the mask canvas pixels, the real painted condition, instead.
    const pixels = await paintedPixels(driver)

    if ((pixels?.count ?? 0) > 0) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 100)
    })
  }

  throw new Error('The segment run painted no mask')
}

async function segmentCase(context, options) {
  const { driver, server } = context
  const seeded = await options.seed(server)
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await openCleanUp(context)

    await runSegment(driver)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function seedOriginal(server) {
  const record = await seedImage(server, `e2e segment original ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  return { record, output }
}

const LINKED_WAIT_MS = 60_000
const POLL_MS = 250

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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

async function waitTool(server, id) {
  const deadline = Date.now() + LINKED_WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(
        `The linked upload run is ${record.status}: ${String(record.error ?? 'no error')}`,
      )
    }

    await sleep(POLL_MS)
  }

  throw new Error('The linked upload run timed out')
}

async function appendVersions(params) {
  const { server, source, count } = params

  for (let index = 0; index < count; index += 1) {
    const record = await server.api('/api/tools', {
      method: 'POST',
      body: JSON.stringify({
        role: 'remove_background',
        engine: 'builtin',
        source,
        fromVersionId: null,
        inputs: { edge: 'soft' },
        origin: { kind: 'tool', tool: 'remove_background', options: {} },
        destination: 'version',
      }),
    })

    await waitTool(server, record.id)
  }
}

async function waitStackCount(server, recordId, count) {
  const deadline = Date.now() + LINKED_WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
      return null
    })

    if (Array.isArray(stack?.versions) && stack.versions.length >= count) {
      return stack
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No stack with ${String(count)} versions on ${recordId}`)
}

async function enterTool(driver, panel, tool) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function pickUpload(driver, slotSelector, name) {
  await clickVisible(driver, slotSelector)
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

async function linkedUploadSegmentCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e segment linked ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  await appendVersions({ server, source, count: 3 })

  const stack = await waitStackCount(server, record.id, 4)
  const v4 = stack.versions[3].id
  const upload = await server.api(`/api/images/${record.id}/outputs/${v4}/frame`, {
    method: 'POST',
    body: JSON.stringify({ versionId: v4 }),
  })

  await appendVersions({ server, source, count: 1 })

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the image prompt bar',
    )
    await enterTool(driver, '[data-image-prompt-bar]', 'clean_up')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="clean_up"]')`,
      WAIT_MS,
      'the clean up tool mode',
    )
    await pickUpload(driver, '[data-image-prompt-bar] [data-tool-bar-input]', upload.originalName)
    await driver.waitFor(
      `window.__e2e.all('[data-image-prompt-bar] [aria-label^="Version "]').length > 0`,
      WAIT_MS,
      'the V4 badge',
    )
    await driver.waitFor(
      `(() => {
        const title = document.querySelector('[data-image-prompt-bar] [data-tool-bar-input-title]')
        return title !== null && title.textContent.includes('\u00b7 V')
      })()`,
      WAIT_MS,
      'the linked upload version title',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.disabled === false`,
      WAIT_MS,
      'the clean up run button',
    )
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(EDITOR)})`, WAIT_MS, 'the editor')

    await runSegment(driver)

    await driver.captureScreenshot('r23-segment-linked-upload')
    await captureDpr2({
      driver,
      width,
      height,
      name: `segment-linked-upload-${String(width)}`,
    })
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function paintedPixels(driver) {
  return driver.evaluate(`(() => {
    const canvas = document.querySelector(${JSON.stringify(CANVAS_PIXELS)})
    if (canvas === null) return null
    const context = canvas.getContext('2d')
    if (context === null) return null
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 0) count += 1
    }
    return { count, area: canvas.width * canvas.height }
  })()`)
}

async function paintedPixelsAfter(driver) {
  const deadline = Date.now() + 600

  for (;;) {
    const pixels = await paintedPixels(driver)

    if ((pixels?.count ?? 0) > 0) {
      return pixels
    }

    if (Date.now() >= deadline) {
      return pixels
    }

    await sleep(20)
  }
}

async function cleanUpEmptyCase(context) {
  const { driver, server } = context
  const seeded = await seedStack(server, {
    label: 'Mask edit',
    toolId: 'mask',
    isFullMask: true,
  })
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await openCleanUp(context)
    await new Promise((resolve) => {
      setTimeout(resolve, 600)
    })

    const before = await paintedPixels(driver)

    if (before === null) {
      throw new Error('The clean up canvas has no pixels')
    }

    if (before.count !== 0) {
      throw new Error(
        `Clean up opened with ${String(before.count)} of ${String(before.area)} pixels painted`,
      )
    }

    const disabledBefore = await driver.evaluate(
      `document.querySelector(${JSON.stringify(SUBMIT)})?.disabled ?? null`,
    )

    if (disabledBefore !== true) {
      throw new Error('Clean up is enabled before the mask is painted')
    }

    await paint(driver)

    const after = await paintedPixelsAfter(driver)

    await driver.waitFor(
      `document.querySelector('[data-clean-up-editor]')?.dataset.cleanUpResult === 'true'`,
      WAIT_MS,
      'the clean up preview result',
    )

    if (after === null || after.count <= 0) {
      throw new Error('The brush painted nothing')
    }

    if (after.count > after.area * 0.1) {
      throw new Error(`The brush painted ${String(after.count)} of ${String(after.area)} pixels`)
    }

    await driver.setViewport(context.width, context.height, 2)
    await driver.captureScreenshot(`clean-up-empty-${String(context.width)}`)
    await driver.setViewport(context.width, context.height, 1)

    console.log(
      `clean up empty ${String(context.width)}: 0 before, ${String(after.count)} of ${String(after.area)} after`,
    )
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

const MASK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function installToolPostCapture(driver) {
  await driver.evaluate(`(() => {
    if (window.__cleanUpToolPosts !== undefined) return true
    window.__cleanUpToolPosts = []
    const original = window.fetch
    window.fetch = async function (...args) {
      const response = await original.apply(this, args)
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const method = (args[1]?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method === 'POST' && url.includes('/api/tools') && response.ok) {
        response.clone().json().then((body) => {
          window.__cleanUpToolPosts.push(body)
        }).catch(() => {})
      }
      return response
    }
    return true
  })()`)
}

async function waitInpaintPost(driver, from) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const posts = await driver.evaluate('window.__cleanUpToolPosts')
    const record = posts.slice(from).find((entry) => {
      return entry.role === 'inpaint'
    })

    if (record !== undefined) {
      return record
    }

    await sleep(100)
  }

  throw new Error('No custom clean up run reached /api/tools')
}

async function customCleanUpCase(context) {
  const { driver, server } = context
  const seeded = await seedStack(server)
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await installToolPostCapture(driver)
    await openCleanUp(context)

    const from = await driver.evaluate('window.__cleanUpToolPosts.length')

    const opened = await driver.evaluate(`(() => {
      const chip = document.querySelector('[data-clean-up-engine-chip]')
      if (chip === null || chip.disabled) return false
      chip.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('The clean up engine picker is not usable')
    }

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Clean up engine"] [data-model-option]')`,
      WAIT_MS,
      'the clean up engine list',
    )

    const picked = await driver.evaluate(`(() => {
      const rows = [...document.querySelectorAll('[aria-label="Clean up engine"] [data-model-option]')]
      const row = rows.find((node) => {
        const text = node.innerText ?? ''
        return text.includes('Demo Clean Up') && node.getAttribute('aria-disabled') !== 'true'
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error('No custom Demo Clean Up engine')
    }

    await paint(driver)
    await driver.waitFor(
      `document.querySelector('${SUBMIT}')?.disabled === false`,
      WAIT_MS,
      'the custom clean up submit',
    )
    await driver.mouseClick(SUBMIT)

    const record = await waitInpaintPost(driver, from)
    const maskIds = record.masks ?? []

    if (maskIds.length !== 1 || !MASK_ID_RE.test(maskIds[0])) {
      throw new Error(`The custom clean up stored mask ids ${JSON.stringify(maskIds)}`)
    }

    const maskResponse = await fetch(`${server.baseUrl}/api/masks/${maskIds[0]}`, {
      headers: { cookie: `upai_session=${server.token}` },
    })

    if (!maskResponse.ok) {
      throw new Error(`The custom clean up mask is missing: ${String(maskResponse.status)}`)
    }

    const stack = await waitForVersion(server, seeded.record.id, 3)
    const created = stack.versions[stack.versions.length - 1]

    if (created.parentId !== seeded.editedId) {
      throw new Error(`The custom clean up version parent is ${String(created.parentId)}`)
    }

    console.log(`custom clean up saved ${created.label} with mask ${maskIds[0]}`)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function cleanUpPendingModelCase(context) {
  const { driver, server, width, height } = context
  const seeded = await seedStack(server)
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await openCleanUp(context)
    await driver.waitFor(
      `document.body.innerText.includes('Download the model to apply')`,
      WAIT_MS,
      'the missing clean up model state',
    )

    await paint(driver)
    await driver.waitFor(
      `(() => {
        const canvas = document.querySelector(${JSON.stringify(CANVAS_PIXELS)})
        if (canvas === null) return false
        const context = canvas.getContext('2d')
        if (context === null) return false
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data
        for (let index = 3; index < data.length; index += 4) {
          if (data[index] > 0) return true
        }
        return false
      })()`,
      WAIT_MS,
      'the painted mask while the model is missing',
    )

    await sleep(400)

    const before = await paintedPixels(driver)
    const resultBefore = await driver.evaluate(
      `document.querySelector('[data-clean-up-editor]')?.dataset.cleanUpResult ?? ''`,
    )

    if (resultBefore !== 'false') {
      throw new Error('The clean up preview ran before the model was installed')
    }

    if (!(before?.count > 0)) {
      throw new Error('The painted strokes did not stay while the model was missing')
    }

    await driver.waitFor(
      `document.body.innerText.includes('Download the model to apply')`,
      WAIT_MS,
      'the download state on the painted strokes',
    )

    await driver.setViewport(width, height, 2)
    console.log(
      `# screenshot ${await driver.captureScreenshot(`R49-C-clean-up-missing-model-${String(width)}`)}`,
    )
    await driver.setViewport(width, height, 1)

    await driver.click('[data-clean-up-engine-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Clean up engine"] [data-model-download]')`,
      WAIT_MS,
      'the engine download action',
    )
    const pickedDownload = await driver.evaluate(`(() => {
      const rows = [...document.querySelectorAll('[aria-label="Clean up engine"] [data-model-option]')]
      const row = rows.find((node) => {
        const download = node.parentElement?.querySelector('[data-model-download]')
        return (node.innerText ?? '').includes('Fast') && download !== null && download !== undefined
      })
      const download = row?.parentElement?.querySelector('[data-model-download]')
      if (download === null || download === undefined) return false
      download.click()
      return true
    })()`)

    if (!pickedDownload) {
      throw new Error('The Fast clean up engine has no download action')
    }

    await driver.waitFor(
      `window.__e2e.exists('[data-download-run]')`,
      WAIT_MS,
      'the clean up model download dialog',
    )
    await captureDpr2({
      driver,
      width,
      height,
      name: `clean-up-model-download-${String(width)}`,
    })
    await driver.click('[data-download-run]')
    await driver.waitFor(
      `document.querySelector('[data-clean-up-editor]')?.dataset.cleanUpResult === 'true'`,
      WAIT_MS,
      'the clean up fill after the mock download',
    )
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-clean-up-editor] img[src*="/api/tools/clean-up/preview"]')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the preview image after the mock download',
    )
    await driver.waitFor(
      `(() => {
        const canvas = document.querySelector(${JSON.stringify(CANVAS_PIXELS)})
        if (canvas === null) return false
        const context = canvas.getContext('2d')
        if (context === null) return false
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data
        for (let index = 3; index < data.length; index += 4) {
          if (data[index] > 0) return false
        }
        return true
      })()`,
      WAIT_MS,
      'the painted strokes to clear after the fill',
    )

    await driver.setViewport(width, height, 2)
    console.log(
      `# screenshot ${await driver.captureScreenshot(`R49-C-clean-up-filled-${String(width)}`)}`,
    )
    await driver.setViewport(width, height, 1)

    console.log(
      `clean up pending model ${String(width)}: kept ${String(before.count)} painted pixels, filled after download`,
    )
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const cleanUpCases = [
  {
    name: 'tools/clean-up',
    run: cleanUpCase,
  },
  {
    name: 'tools/clean-up-empty-mask',
    run: cleanUpEmptyCase,
  },
  {
    name: 'tools/clean-up-custom-mask',
    run: customCleanUpCase,
  },
  {
    name: 'tools/clean-up-pending-model',
    run: cleanUpPendingModelCase,
    serverEnv: { E2E_MODEL_DOWNLOAD: 'success' },
  },
  {
    name: 'tools/segment-original',
    run: (context) => {
      return segmentCase(context, { seed: seedOriginal })
    },
  },
  {
    name: 'tools/segment-tool-version',
    run: (context) => {
      return segmentCase(context, { seed: (server) => seedStack(server) })
    },
  },
  {
    name: 'tools/segment-mask-composite',
    run: (context) => {
      return segmentCase(context, {
        seed: (server) => seedStack(server, { label: 'Mask edit', toolId: 'mask' }),
      })
    },
  },
  {
    name: 'tools/segment-linked-upload',
    run: linkedUploadSegmentCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
