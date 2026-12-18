import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const POLL_MS = 250
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const AREAS = '[data-mask-area-rect], [data-mask-area-brush]'

async function deleteRecord(server, id) {
  await server.api(`/api/images/${id}`, { method: 'DELETE' }).catch(() => null)
}

function areaCount() {
  return `window.__e2e.all(${JSON.stringify(AREAS)}).length`
}

async function waitForAreaCount(driver, count, label) {
  await driver.waitFor(
    `${areaCount()} === ${String(count)}`,
    WAIT_MS,
    `${String(count)} mask areas ${label}`,
  )
}

async function maskDataUrl(params) {
  const { width, height, isLeft } = params
  const pixels = Buffer.alloc(width * height * 4)
  const start = isLeft ? 0 : Math.floor(width / 2)
  const end = isLeft ? Math.floor(width / 2) : width

  for (let y = 0; y < height; y += 1) {
    for (let x = start; x < end; x += 1) {
      const offset = (y * width + x) * 4
      pixels[offset] = 255
      pixels[offset + 1] = 255
      pixels[offset + 2] = 255
      pixels[offset + 3] = 255
    }
  }

  const png = await sharp(pixels, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()

  return `data:image/png;base64,${png.toString('base64')}`
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function seedOriginalVersion(server, record, output) {
  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return versionId
}

async function waitForMaskVersion(server, recordId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`)
    const version = (stack?.versions ?? []).find((entry) => {
      return entry.label === 'Mask edit' && entry.hidden !== true && entry.status === 'completed'
    })

    if (version !== undefined) {
      return version
    }

    await sleep(POLL_MS)
  }

  throw new Error('No Mask edit version appeared on the source record')
}

async function seedMaskEditVersion(server, record, output) {
  const rootId = await seedOriginalVersion(server, record, output)
  const upload = await server.api(`/api/images/${record.id}/outputs/${output.id}/frame`, {
    method: 'POST',
    body: JSON.stringify({ versionId: rootId }),
  })
  const width = output.width ?? record.width
  const height = output.height ?? record.height
  const masks = [
    await maskDataUrl({ width, height, isLeft: true }),
    await maskDataUrl({ width, height, isLeft: false }),
  ]
  const stored = await server.api('/api/masks', {
    method: 'POST',
    body: JSON.stringify({ pngs: masks }),
  })
  const createdAt = new Date().toISOString()
  const areas = stored.ids.map((maskId) => {
    return {
      id: maskId,
      shape: 'brush',
      rect: null,
      maskFile: maskId,
      refId: null,
      refVersionId: null,
      createdAt,
    }
  })

  await server.api('/api/images', {
    method: 'POST',
    body: JSON.stringify({
      presetId: 'seedream-5-0-flash',
      prompt: 'e2e mask delete',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: 'auto',
      references: [],
      seed: null,
      maskPrimaryImageId: upload.id,
      maskRefIds: [],
      masks,
      maskSourceRecordId: record.id,
      maskDoc: {
        schemaVersion: 2,
        primaryImageId: upload.id,
        primaryVersionId: rootId,
        areas,
      },
      maskMode: {
        transport: 'guide',
        regions: stored.ids.map((maskId, offset) => {
          return { index: offset + 1, maskId, refIds: [] }
        }),
      },
    }),
  })

  return waitForMaskVersion(server, record.id)
}

async function openVersionRow(driver, versionId) {
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]')
      if (button === null) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    'the mask version row',
  )
}

async function waitForEditSlotEnabled(driver, versionId) {
  const selector = `[role="dialog"] [data-edit-version="${versionId}"] [data-edit-slot]`

  await driver.waitFor(
    `(() => {
      const edit = document.querySelector(${JSON.stringify(selector)})
      return edit !== null && edit.disabled !== true
    })()`,
    WAIT_MS,
    'the mask edit button',
  )
}

async function openStoredMask(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask delete')
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const maskVersion = await seedMaskEditVersion(server, record, output)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  const tile = `[data-demo-record="${record.id}"]`

  await driver.waitFor(
    `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
    WAIT_MS,
    'the source image tile',
  )
  await driver.click(tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await openVersionRow(driver, maskVersion.id)
  await waitForEditSlotEnabled(driver, maskVersion.id)
  await driver.click(
    `[role="dialog"] [data-edit-version="${maskVersion.id}"] [aria-label="Edit mask"]`,
  )
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the image viewer to close after edit',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    15_000,
    'the mask card after edit',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`, WAIT_MS, 'the editor')

  return { record, output }
}

async function openAreaOptions(driver, index) {
  const opened = await driver.evaluate(`(() => {
    const areas = window.__e2e.all(${JSON.stringify(AREAS)})
    const area = areas[${String(index)}]
    if (area === undefined) return false
    const button = area.querySelector('button')
    if (button === null) return false
    button.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    return true
  })()`)

  if (!opened) {
    throw new Error(`No mask area at ${String(index)}`)
  }

  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Remove area')`,
    WAIT_MS,
    'the area options popover',
  )
}

async function confirmDeleteLayer(driver) {
  await driver.waitFor(
    `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
      return node.getAttribute('aria-hidden') !== 'true' && node.innerText.includes('Delete layer?')
    })`,
    WAIT_MS,
    'the delete layer confirm',
  )

  const clicked = await driver.evaluate(`(() => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.getAttribute('aria-hidden') !== 'true' && node.innerText.includes('Delete layer?')
    })
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Delete')
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Delete button in the delete layer confirm')
  }
}

async function removeAreaWithButton(driver, index) {
  await openAreaOptions(driver, index)
  await driver.evaluate(`document.querySelector('[data-remove-area]')?.click()`)
  await confirmDeleteLayer(driver)
}

async function pressUndo(driver) {
  const modifiers = process.platform === 'darwin' ? 4 : 2

  await driver.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'z',
    code: 'KeyZ',
    modifiers,
  })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', modifiers })
}

async function paintStroke(driver) {
  await driver.clickLabel('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.2

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 12; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 12,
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

async function segmentClick(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const x = rect.x + rect.width * 0.55
  const y = rect.y + rect.height * 0.45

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
}

function pageErrorsOf(driver, errors) {
  driver.on('Runtime.exceptionThrown', (params) => {
    errors.push(
      params.exceptionDetails?.exception?.description ??
        params.exceptionDetails?.text ??
        'exception',
    )
  })
  driver.on('Runtime.consoleAPICalled', (params) => {
    if (params.type !== 'error') {
      return
    }

    const text = params.args
      .map((arg) => {
        return arg.value ?? arg.description ?? ''
      })
      .join(' ')

    if (!text.includes('CSP violation')) {
      errors.push(text)
    }
  })
}

function throwPageErrors(errors) {
  if (errors.length > 0) {
    throw new Error(`Page errors: ${errors.join(' | ')}`)
  }
}

async function waitForTruth(check, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    if (check()) {
      return
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })
  }

  throw new Error(`Timed out waiting for ${message}`)
}

async function maskDeleteCase(context) {
  const { driver, server } = context
  const errors = []
  pageErrorsOf(driver, errors)
  let recordId = null

  try {
    const stored = await openStoredMask(context)
    recordId = stored.record.id
    const healthBefore = await server.api('/api/health')

    // Two stored masks load as two areas.
    await waitForAreaCount(driver, 2, 'after the stored masks load')

    // Keyboard Delete removes the selected area.
    await driver.waitFor(
      `(() => {
        const area = window.__e2e.all(${JSON.stringify(AREAS)})[0]
        if (area === undefined) return false
        const button = area.querySelector('button')
        if (button === null) return false
        button.click()
        return true
      })()`,
      30_000,
      'the first mask area option button',
    )
    await driver.pressKey('Delete', 'Delete')
    await waitForAreaCount(driver, 1, 'after the keyboard delete')

    // The area options button removes the last area.
    await removeAreaWithButton(driver, 0)
    await waitForAreaCount(driver, 0, 'after the options delete')

    const applyDisabled = await driver.evaluate(`(() => {
      const apply = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Apply')
      return apply?.disabled ?? null
    })()`)

    if (applyDisabled !== true) {
      throw new Error(`Apply stays enabled after deleting the last area: ${String(applyDisabled)}`)
    }

    // Undo after deleting the last area must not restore a ghost area.
    await pressUndo(driver)
    await waitForAreaCount(driver, 0, 'after the undo')

    // Delete a painted area while a segment run is in flight.
    await paintStroke(driver)
    await waitForAreaCount(driver, 1, 'after the first stroke')
    await driver.clickLabel('Segment')

    let pausedRequest = null
    const offPaused = driver.on('Fetch.requestPaused', (params) => {
      if (params.request.url.includes('/api/tools/segment')) {
        pausedRequest = params.requestId
      }
    })
    await driver.send('Fetch.enable', {
      patterns: [{ urlPattern: '*/api/tools/segment*', requestStage: 'Request' }],
    })

    try {
      await segmentClick(driver)
      await waitForTruth(() => pausedRequest !== null, WAIT_MS, 'the segment request')
      await driver.pressKey('Delete', 'Delete')
      await waitForAreaCount(driver, 0, 'after the delete during the segment run')
      await driver.send('Fetch.continueRequest', { requestId: pausedRequest })
      await new Promise((resolve) => {
        setTimeout(resolve, 1500)
      })
      await waitForAreaCount(driver, 0, 'after the segment run settles')
    } finally {
      offPaused()
      await driver.send('Fetch.disable').catch(() => null)
    }

    // Delete after Apply.
    await paintStroke(driver)
    await waitForAreaCount(driver, 1, 'after the second stroke')
    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close',
    )
    // The apply lands in the prompt store after the editor closes. Reopen after it does.
    await driver.waitFor(
      `(() => {
        const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
        if (raw === null) return false
        const state = JSON.parse(raw).state
        const areas = state?.maskDoc?.areas ?? []
        return areas.length === 1 && state?.maskMode !== null
      })()`,
      WAIT_MS,
      'the applied mask in the draft',
    )

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForAreaCount(driver, 1, 'after reopening the applied mask')
    await driver.pressKey('Delete', 'Delete')
    await waitForAreaCount(driver, 0, 'after deleting the applied mask')

    const applyAfterApply = await driver.evaluate(`(() => {
      const apply = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Apply')
      return apply?.disabled ?? null
    })()`)

    if (applyAfterApply !== true) {
      throw new Error(
        `Apply stays enabled after deleting an applied mask: ${String(applyAfterApply)}`,
      )
    }

    // Deleting a mask never restarts the local server.
    const healthAfter = await server.api('/api/health')

    if (healthAfter.pid !== healthBefore.pid) {
      throw new Error(
        `The server restarted after Delete: pid ${String(healthBefore.pid)} to ${String(healthAfter.pid)}`,
      )
    }

    throwPageErrors(errors)
  } finally {
    if (recordId !== null) {
      await deleteRecord(server, recordId)
    }
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskDeleteCases = [
  {
    name: 'tools/mask-delete',
    run: maskDeleteCase,
  },
]
