import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import {
  clickGenerate,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
} from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 120_000
const POLL_MS = 250

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function version(params) {
  const { id, parentId, label, file, width, height, createdAt, durationSec } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt,
    status: 'completed',
    ...(durationSec === undefined ? {} : { durationSec }),
  }
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

/**
 * Seeds one image record with five versions, V5 as the cover and V3 selected later.
 */
async function seedImageStack(server) {
  const record = await seedImage(server, `e2e ref selected image ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'].map(() => {
    return randomUUID()
  })
  const files = ids.map((id) => {
    return `${id}.png`
  })
  const colors = [
    { r: 20, g: 20, b: 20 },
    { r: 200, g: 0, b: 0 },
    { r: 0, g: 200, b: 0 },
    { r: 0, g: 0, b: 200 },
    { r: 200, g: 200, b: 0 },
  ]

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index < ids.length; index += 1) {
    await solidPng(path.join(dir, files[index]), output, colors[index])
  }

  const labels = ['Original', 'Upscale 2x', 'Mask edit', 'Upscale 4x', 'Crop']
  const stack = {
    recordId: record.id,
    coverId: ids[4],
    versions: ids.map((id, index) => {
      return version({
        id,
        parentId: index === 0 ? null : ids[index - 1],
        label: labels[index],
        createdAt: `2026-01-01T00:00:0${String(index)}.000Z`,
        file: index === 0 ? `images/${output.file}` : `edits/${record.id}/${files[index]}`,
        width: output.width,
        height: output.height,
      })
    }),
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: ids[4] }),
  })

  return {
    record,
    outputId: output.id,
    selectedId: ids[2],
    selectedFile: files[2],
  }
}

/**
 * Seeds one video record with five versions, V5 as the cover and V3 selected later.
 */
async function seedVideoStack(server) {
  const record = await seedVideo(server, `e2e ref selected video ${String(Date.now())}`)
  const output = record.output

  if (output === undefined) {
    throw new Error('The seeded video has no saved output')
  }

  const source = path.join(server.storageRoot, 'videos', output.video)
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const ids = ['v1', 'v2', 'v3', 'v4', 'v5'].map(() => {
    return randomUUID()
  })
  const files = ids.map((id) => {
    return `${id}.mp4`
  })

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index < ids.length; index += 1) {
    await fs.copyFile(source, path.join(dir, files[index]))
  }

  const labels = ['Original', 'Upscale 2x', 'Mask edit', 'Upscale 4x', 'Crop']
  const stack = {
    recordId: record.id,
    coverId: ids[4],
    versions: ids.map((id, index) => {
      return version({
        id,
        parentId: index === 0 ? null : ids[index - 1],
        label: labels[index],
        createdAt: `2026-01-01T00:00:0${String(index)}.000Z`,
        file: index === 0 ? `videos/${output.video}` : `edits/${record.id}/${files[index]}`,
        width: output.width ?? 1280,
        height: output.height ?? 720,
        durationSec: output.durationSec,
      })
    }),
  }

  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: ids[4] }),
  })

  return {
    record,
    selectedId: ids[2],
    selectedFile: files[2],
  }
}

function imageItemSelector(outputId) {
  return `#history-item-${outputId} [role="button"]`
}

async function clickDialogButton(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const buttons = window.__e2e
      .all('button')
      .filter((node) => node.getClientRects().length > 0)
    const button = buttons.find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)} || node.getAttribute('aria-label') === ${JSON.stringify(label)}
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    const labels = await driver.evaluate(`window.__e2e
      .all('button')
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => node.innerText.trim() || node.getAttribute('aria-label'))
      .slice(0, 40)`)

    throw new Error(`No ${label} button in the viewer: ${JSON.stringify(labels)}`)
  }
}

async function waitVersionStrip(driver, label) {
  const deadline = Date.now() + 30_000

  while (Date.now() < deadline) {
    const found = await driver.evaluate(
      `window.__e2e.exists('[role="dialog"] [aria-label="View V3 · Mask edit"]')`,
    )

    if (found) {
      return
    }

    await sleep(POLL_MS)
  }

  const dump = await driver.evaluate(`(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')]
    return {
      dialogs: dialogs.map((node) => {
        return node.getAttribute('aria-label')
      }),
      text: dialogs.map((node) => {
        return node.innerText.slice(0, 800)
      }),
      labels: dialogs.flatMap((node) => {
        return [...node.querySelectorAll('[aria-label]')].map((child) => {
          return child.getAttribute('aria-label')
        })
      }).slice(0, 60),
    }
  })()`)

  throw new Error(`No ${label} version strip: ${JSON.stringify(dump)}`)
}

async function selectVersion(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    if (dialog === null) return false
    const button = dialog.querySelector('[aria-label=${JSON.stringify(`View ${label}`)}]')
    if (button === null) return false
    button.click()
    return true
  })()`)

  assert(clicked, `No version row ${label}`)
}

async function waitRefChip(driver, box, versionNumber) {
  await driver.waitFor(
    `window.__e2e.exists('${box} [aria-label^="Version ${String(versionNumber)}"]')`,
    WAIT_MS,
    `the V${String(versionNumber)} reference chip`,
  )
}

/**
 * Finds the upload linked from one record at one version.
 */
async function findLinkedUpload(server, kind, recordId, versionId) {
  const items = await server.api(`/api/uploads?kind=${kind}`)

  return (
    items.find((item) => {
      return item.sourceRecordId === recordId && item.refVersionId === versionId
    }) ?? null
  )
}

/**
 * Asserts the linked upload carries the selected V3 file.
 */
function assertV3Upload(upload, stack) {
  assert(upload !== null, 'No upload links the V3 file')
  assert(
    upload.refVersionId === stack.selectedId,
    `Expected refVersionId ${stack.selectedId}, got ${String(upload.refVersionId)}`,
  )
  assert(
    String(upload.target).endsWith(stack.selectedFile),
    `Expected the V3 file ${stack.selectedFile}, got ${String(upload.target)}`,
  )
}

async function waitNewImage(server, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api('/api/images')
    const created = result.items.find((item) => {
      return !before.includes(item.id) && item.status === 'completed'
    })

    if (created !== undefined) {
      return created
    }

    await sleep(POLL_MS)
  }

  throw new Error('The image generation never finished')
}

async function waitNewVideo(server, before) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api('/api/generations')
    const created = result.items.find((item) => {
      return !before.includes(item.id) && item.status === 'completed'
    })

    if (created !== undefined) {
      return created
    }

    await sleep(POLL_MS)
  }

  throw new Error('The video generation never finished')
}

async function recordIds(server) {
  const result = await server.api('/api/images')

  return result.items.map((item) => {
    return item.id
  })
}

async function videoIds(server) {
  const result = await server.api('/api/generations')

  return result.items.map((item) => {
    return item.id
  })
}

async function deleteRecords(server, keep) {
  const images = await server.api('/api/images')

  for (const item of images.items) {
    if (keep.has(item.id)) {
      continue
    }

    await server.api(`/api/images/${item.id}`, { method: 'DELETE' }).catch(() => null)
  }

  const videos = await server.api('/api/generations')

  for (const item of videos.items) {
    if (keep.has(item.id)) {
      continue
    }

    await server.api(`/api/generations/${item.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function assertChipOpensVersion(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-image-references] button[aria-label^="Preview "]')`,
    WAIT_MS,
    'the image reference tile',
  )
  await driver.evaluate(
    `document.querySelector('[data-image-references] button[aria-label^="Preview "]').click()`,
  )
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer opened')
  await waitVersionStrip(driver, 'image')

  const current = await driver.evaluate(`(() => {
    const row = document.querySelector('[role="dialog"] [data-edit-current="true"]')
    return row === null ? null : row.innerText
  })()`)

  assert(
    current !== null && current.includes('V3'),
    `Expected the viewer on V3, got ${String(current)}`,
  )

  await driver.evaluate(`document.querySelector('[role="dialog"] [aria-label="Close"]').click()`)
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')
}

async function imageViewerReference(context, stack) {
  const { driver, server } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.imageDraft,
    STORAGE_KEYS.imageView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${stack.outputId}')`,
    WAIT_MS,
    'the image card',
  )

  await driver.evaluate(`document.querySelector('${imageItemSelector(stack.outputId)}').click()`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await waitVersionStrip(driver, 'image')
  await selectVersion(driver, 'V3 · Mask edit')
  await clickDialogButton(driver, 'Reference')
  await waitRefChip(driver, '[data-image-references]', 3)

  const upload = await findLinkedUpload(server, 'image', stack.record.id, stack.selectedId)

  assert(upload !== null, 'No image upload links the V3 file')
  assert(
    upload.refVersionId === stack.selectedId,
    `Expected refVersionId ${stack.selectedId}, got ${String(upload.refVersionId)}`,
  )
  assert(
    String(upload.target).endsWith(stack.selectedFile),
    `Expected the V3 file ${stack.selectedFile}, got ${String(upload.target)}`,
  )

  await assertChipOpensVersion(driver)

  const before = await recordIds(server)
  const prompt = `e2e ref selected image submit ${String(Date.now())}`

  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  const record = await waitNewImage(server, before)

  assert(
    record.input.references[0] === upload.id,
    'The submitted image request did not carry the V3 reference',
  )
}

async function videoViewerReference(context, stack) {
  const { driver, server } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.videoDraft,
    STORAGE_KEYS.historyView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    15_000,
    'the video references box',
  )
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${stack.record.id}')`,
    WAIT_MS,
    'the video card',
  )

  await driver.evaluate(
    `document.querySelector('#history-item-${stack.record.id} [role="button"]').click()`,
  )
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the video viewer')
  await waitVersionStrip(driver, 'video')
  await selectVersion(driver, 'V3 · Mask edit')

  await driver.waitFor(
    `window.__e2e.all('[data-slot="toolbar"] button').filter((node) => {
      return node.innerText.trim() === 'Reference' && !node.disabled
    }).length === 1`,
    WAIT_MS,
    'the enabled viewer reference button',
  )
  await driver.evaluate(
    `window.__e2e.all('[data-slot="toolbar"] button').find((node) => {
      return node.innerText.trim() === 'Reference' && !node.disabled
    }).click()`,
  )

  await waitRefChip(driver, '[data-references-box]', 3)

  const upload = await findLinkedUpload(server, 'video', stack.record.id, stack.selectedId)

  assert(upload !== null, 'No video upload links the V3 file')
  assert(
    upload.refVersionId === stack.selectedId,
    `Expected refVersionId ${stack.selectedId}, got ${String(upload.refVersionId)}`,
  )
  assert(
    String(upload.target).endsWith(stack.selectedFile),
    `Expected the V3 file ${stack.selectedFile}, got ${String(upload.target)}`,
  )

  const before = await videoIds(server)
  const prompt = `e2e ref selected video submit ${String(Date.now())}`

  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  const record = await waitNewVideo(server, before)

  assert(
    record.input.references[0] === upload.id,
    'The submitted video request did not carry the V3 reference',
  )
}

async function videoRowMoreMenu(context, stack) {
  const { driver, server } = context
  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.videoDraft,
    STORAGE_KEYS.historyView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    15_000,
    'the video references box',
  )
  await setView(driver, 'List')

  const row = `[data-demo-record="${stack.record.id}"]`

  await driver.waitFor(
    `window.__e2e.exists('${row} [aria-label="View V3 · Mask edit"]')`,
    WAIT_MS,
    'the row version strip',
  )
  await driver.evaluate(
    `document.querySelector('${row} [aria-label="View V3 · Mask edit"]').click()`,
  )
  await driver.mouseClick(`${row} [aria-label="More actions"]`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.includes('Add video as reference'))`,
    15_000,
    'the video reference menu item',
  )
  await driver.clickText('Add video as reference')
  await waitRefChip(driver, '[data-references-box]', 3)

  const upload = await findLinkedUpload(server, 'video', stack.record.id, stack.selectedId)

  assert(upload !== null, 'No row upload links the V3 file')
  assert(
    upload.refVersionId === stack.selectedId,
    `Expected refVersionId ${stack.selectedId}, got ${String(upload.refVersionId)}`,
  )
  assert(
    String(upload.target).endsWith(stack.selectedFile),
    `Expected the V3 file ${stack.selectedFile}, got ${String(upload.target)}`,
  )
}

async function dragRowHandleToRefs(driver, row) {
  const handle = `${row} [data-drag-handle]`

  const handlePoint = await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(handle)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })()`)

  assert(handlePoint !== null, 'The row drag handle is missing')

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: handlePoint.x,
    y: handlePoint.y,
  })
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(handle)})
      if (node === null) return false
      return getComputedStyle(node).pointerEvents === 'auto'
    })()`,
    WAIT_MS,
    'the row drag handle',
  )

  const points = await driver.evaluate(`(() => {
    const from = document.querySelector(${JSON.stringify(handle)})
    const to = document.querySelector('[data-references-box]')
    if (from === null || to === null) return null
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    return {
      fromX: a.left + a.width / 2,
      fromY: a.top + a.height / 2,
      toX: b.left + b.width / 2,
      toY: b.top + b.height / 2,
    }
  })()`)

  assert(points !== null, 'The row drag handle or references box is missing')

  const steps = 8

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: points.fromX,
    y: points.fromY,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: points.fromX,
    y: points.fromY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let index = 1; index <= steps; index += 1) {
    const x = points.fromX + ((points.toX - points.fromX) * index) / steps
    const y = points.fromY + ((points.toY - points.fromY) * index) / steps

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: points.toX,
    y: points.toY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function videoRowDragReference(context, stack) {
  const { driver, server } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.videoDraft,
    STORAGE_KEYS.historyView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    15_000,
    'the video references box',
  )
  await setView(driver, 'List')

  const row = `[data-demo-record="${stack.record.id}"]`
  const before = new Set(
    (await server.api('/api/uploads?kind=video')).map((item) => {
      return item.id
    }),
  )

  await driver.waitFor(
    `window.__e2e.exists('${row} [aria-label="View V3 · Mask edit"]')`,
    WAIT_MS,
    'the row version strip',
  )
  await driver.evaluate(
    `document.querySelector('${row} [aria-label="View V3 · Mask edit"]').click()`,
  )
  await dragRowHandleToRefs(driver, row)
  await waitRefChip(driver, '[data-references-box]', 3)

  const after = await server.api('/api/uploads?kind=video')
  const created = after.filter((item) => {
    return (
      !before.has(item.id) &&
      item.sourceRecordId === stack.record.id &&
      item.refVersionId === stack.selectedId
    )
  })

  assert(created.length === 1, 'The row drag created no V3 upload')
  assertV3Upload(created[0], stack)
}

async function openImageStackGrid(context, stack) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [
    STORAGE_KEYS.imageDraft,
    STORAGE_KEYS.imageView,
    STORAGE_KEYS.workspaceTab,
  ])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${stack.outputId}')`,
    WAIT_MS,
    'the image card',
  )
}

async function openImageViewerOnV3(context, stack) {
  const { driver } = context

  await openImageStackGrid(context, stack)
  await driver.evaluate(`document.querySelector('${imageItemSelector(stack.outputId)}').click()`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await waitVersionStrip(driver, 'image')
  await selectVersion(driver, 'V3 · Mask edit')
}

async function closeViewer(driver) {
  await driver.evaluate(`document.querySelector('[role="dialog"] [aria-label="Close"]').click()`)
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')
}

async function imageCardReference(context, stack) {
  const { driver, server } = context

  await openImageViewerOnV3(context, stack)

  const clicked = await driver.evaluate(`(() => {
    const node = document.querySelector('#history-item-${stack.outputId} [aria-label="Reference"]')
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No Reference action on the image card')
  await waitRefChip(driver, '[data-image-references]', 3)
  assertV3Upload(await findLinkedUpload(server, 'image', stack.record.id, stack.selectedId), stack)
  await closeViewer(driver)
}

async function imageDetailsReference(context, stack) {
  const { driver, server } = context

  await openImageViewerOnV3(context, stack)

  const clicked = await driver.evaluate(`(() => {
    const node = document.querySelector('[role="dialog"] [data-details-footer] [aria-label="Reference"]')
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No Reference action in the details footer')
  await waitRefChip(driver, '[data-image-references]', 3)
  assertV3Upload(await findLinkedUpload(server, 'image', stack.record.id, stack.selectedId), stack)
  await closeViewer(driver)
}

async function imageSelectionToolbarReference(context, stack) {
  const { driver, server } = context

  await openImageViewerOnV3(context, stack)

  const selected = await driver.evaluate(`(() => {
    const node = document.querySelector('#history-item-${stack.outputId} [role="checkbox"]')
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(selected, 'No selection checkbox on the image card')
  await driver.waitFor(
    `!document.querySelector('[role="toolbar"]')?.hasAttribute('inert')`,
    WAIT_MS,
    'the active selection toolbar',
  )

  const clicked = await driver.evaluate(`(() => {
    const node = document.querySelector('[role="toolbar"] [aria-label="Reference"]')
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No Reference action in the selection toolbar')
  await waitRefChip(driver, '[data-image-references]', 3)

  const upload = await findLinkedUpload(server, 'image', stack.record.id, stack.selectedId)

  assertV3Upload(upload, stack)

  await closeViewer(driver)

  const before = await recordIds(server)
  const prompt = `e2e ref selection submit ${String(Date.now())}`

  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  const record = await waitNewImage(server, before)

  assert(
    record.input.references.length === 1 && record.input.references[0] === upload.id,
    'The submitted image request did not carry only the V3 reference',
  )
}

async function imagePickerHistoryV3(context, stack) {
  const { driver, server } = context

  await openImageStackGrid(context, stack)
  await openImagePicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-picker-tile]')`,
    WAIT_MS,
    'the image generation tile',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-picker-tile] [aria-label^="Version "]')`,
    15_000,
    'the picker version chip',
  )

  const opened = await driver.evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-picker-tile]')].find((node) => {
      return node.querySelector('[aria-label^="Version "]') !== null
    })
    const chip = tile?.querySelector('[aria-label^="Version "]')
    if (chip === null || chip === undefined) return false
    chip.click()
    return true
  })()`)

  assert(opened, 'No version chip on the picker tile')
  await driver.waitFor(
    `window.__e2e.exists('[data-version-popover]')`,
    WAIT_MS,
    'the version popover',
  )

  const picked = await driver.evaluate(`(() => {
    const rows = [...document.querySelectorAll('[data-version-popover] button')]
    const row = rows.find((node) => node.innerText.includes('V3'))
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  assert(picked, 'No V3 row in the picker version popover')
  await driver.waitFor(
    `!window.__e2e.exists('[data-version-popover]')`,
    WAIT_MS,
    'the version popover to close',
  )
  await driver.waitFor(
    `window.__e2e.all('[data-picker-tile] [aria-label^="Version "]').some((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Version 3')
    })`,
    5_000,
    'the picker chip to show V3',
  )

  const used = await driver.evaluate(`(() => {
    const tile = [...document.querySelectorAll('[data-picker-tile]')].find((node) => {
      return node.querySelector('[aria-label^="Version "]') !== null
    })
    const node = tile?.querySelector('button[aria-label^="Use "]')
    if (node === null || node === undefined) return false
    node.click()
    return true
  })()`)

  assert(used, 'No pick button on the picker tile')
  await waitRefChip(driver, '[data-image-references]', 3)
  assertV3Upload(await findLinkedUpload(server, 'image', stack.record.id, stack.selectedId), stack)
  await driver.clickLabel('Close picker')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Close picker"]')`,
    WAIT_MS,
    'the picker to close',
  )
}

async function selectedVersionCase(context) {
  const { server } = context
  // Keep the runner seed and any earlier records so the next case still finds them.
  const keep = new Set([...(await recordIds(server)), ...(await videoIds(server))])
  const imageStack = await seedImageStack(server)
  const videoStack = await seedVideoStack(server)

  try {
    await videoRowDragReference(context, videoStack)
    await videoViewerReference(context, videoStack)
    await videoRowMoreMenu(context, videoStack)
    await imageViewerReference(context, imageStack)
    await imageCardReference(context, imageStack)
    await imageDetailsReference(context, imageStack)
    await imageSelectionToolbarReference(context, imageStack)
    await imagePickerHistoryV3(context, imageStack)
  } finally {
    await deleteRecords(server, keep)
  }

  console.log('reference selected version passed')
}

export const widths = [1440]

export const globs = [
  'src/features/generator/media-actions.ts',
  'src/features/generator/record-input.ts',
  'src/features/generator/references/ReferencesGrid.tsx',
  'src/features/history/actions/image-actions.ts',
  'src/features/history/actions/record-menu-actions.ts',
  'src/features/history/selection/**',
  'src/features/history/list/HistoryRowMedia.tsx',
  'src/features/history/list/HistoryTile.tsx',
  'src/features/history/list/RowDragHandle.tsx',
  'src/features/history/list/feed-layout.ts',
  'src/features/history/list/use-row-reference-drag.ts',
  'src/features/media-picker/picker/GenerationTile.tsx',
  'src/features/shared/history-version-store.ts',
  'src/features/shared/pointer-drag-payload.ts',
  'src/features/viewers/ViewerUseButton.tsx',
]

export const referenceSelectedVersionCases = [
  {
    name: 'references/selected-version',
    run: selectedVersionCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
