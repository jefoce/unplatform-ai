import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'

import {
  captureDpr2,
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  setView,
  tileClick,
} from '../lib/dom.mjs'
import { fetchRetry } from '../lib/fetch-retry.mjs'
import { buildMaskAspectRoot, MASK_ASPECT_SOURCE_PROMPT } from '../lib/mask-aspect-fixture.mjs'
import { requestError } from '../lib/request-error.mjs'
import { withScreenLock } from '../lib/screen-lock.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const CANVAS_PIXELS = '[data-mask-canvas] canvas[aria-label="Mask canvas"]'
const SIZE = '[aria-label="Brush size"]'
const IMAGE_TOLERANCE = 12
const TINT_TOLERANCE = 40
const TINT_CHANGE = 20
const TINT_MARGIN = 10
const MATCH_FRACTION = 0.7
const SAMPLE_BOX = { x: 0.25, y: 0.15, width: 0.5, height: 0.4 }
const TINT = { r: 255, g: 92, b: 92, alpha: 140 / 255 }

function channelDistance(a, b) {
  return Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b))
}

function tinted(color) {
  return {
    r: Math.round(color.r * (1 - TINT.alpha) + TINT.r * TINT.alpha),
    g: Math.round(color.g * (1 - TINT.alpha) + TINT.g * TINT.alpha),
    b: Math.round(color.b * (1 - TINT.alpha) + TINT.b * TINT.alpha),
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function absolutePixel(frame, x, y) {
  const px = Math.min(frame.info.width - 1, Math.max(0, Math.round(x)))
  const py = Math.min(frame.info.height - 1, Math.max(0, Math.round(y)))
  const index = (py * frame.info.width + px) * frame.info.channels

  return { r: frame.data[index], g: frame.data[index + 1], b: frame.data[index + 2] }
}

function stagePixel(frame, rect, xRatio, yRatio) {
  return absolutePixel(frame, rect.x + rect.width * xRatio, rect.y + rect.height * yRatio)
}

function matchingFraction(frame, rect, color, tolerance) {
  const x0 = Math.floor(rect.x + rect.width * SAMPLE_BOX.x)
  const y0 = Math.floor(rect.y + rect.height * SAMPLE_BOX.y)
  const x1 = Math.min(
    frame.info.width,
    Math.ceil(rect.x + rect.width * (SAMPLE_BOX.x + SAMPLE_BOX.width)),
  )
  const y1 = Math.min(
    frame.info.height,
    Math.ceil(rect.y + rect.height * (SAMPLE_BOX.y + SAMPLE_BOX.height)),
  )
  let matching = 0
  let total = 0

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const index = (y * frame.info.width + x) * frame.info.channels

      if (
        Math.abs(frame.data[index] - color.r) <= tolerance &&
        Math.abs(frame.data[index + 1] - color.g) <= tolerance &&
        Math.abs(frame.data[index + 2] - color.b) <= tolerance
      ) {
        matching += 1
      }

      total += 1
    }
  }

  return matching / total
}

/**
 * Center pixel of the saved mock image, which is a solid PNG.
 */
async function imageColor(server, output) {
  const file = path.join(server.storageRoot, 'images', output.file)
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true })
  const x = Math.floor(info.width / 2)
  const y = Math.floor(info.height / 2)
  const index = (y * info.width + x) * info.channels

  return { r: data[index], g: data[index + 1], b: data[index + 2] }
}

/**
 * Seeds a solid image whose color sits far enough from the brush tint for the
 * painted stroke to change the sampled pixels.
 */
async function seedMaskImage(server, width) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const record = await seedImage(
      server,
      `e2e mask ${String(width)} ${String(Date.now())} ${String(attempt)}`,
    )
    const output = record.outputs.find((entry) => {
      return entry.status === 'saved'
    })

    if (output !== undefined) {
      const base = await imageColor(server, output)

      if (channelDistance(base, tinted(base)) >= TINT_CHANGE + TINT_MARGIN) {
        return { record, output }
      }
    }

    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }

  throw new Error(`No mask seed image far enough from the tint for width ${String(width)}`)
}

async function captureViewport(driver) {
  const data = await withScreenLock(async () => {
    // A shared browser has one front page, so hold the foreground for the capture.
    await driver.send('Page.bringToFront')
    await driver.evaluate(`new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve)
      })
    })`)

    const shot = await driver.send('Page.captureScreenshot', { format: 'png' })

    return shot.data
  })

  return sharp(Buffer.from(data, 'base64')).raw().toBuffer({ resolveWithObject: true })
}

const UNDO_MODIFIERS = process.platform === 'darwin' ? 4 : 2
const REDO_MODIFIERS = UNDO_MODIFIERS | 8

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function signatureOf() {
  return `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`
}

function sizeOf() {
  return `Number(document.querySelector(${JSON.stringify(SIZE)})?.getAttribute('aria-valuenow') ?? 0)`
}

async function pressModified(driver, modifiers) {
  const key = {
    key: 'z',
    code: 'KeyZ',
    windowsVirtualKeyCode: 90,
    nativeVirtualKeyCode: 90,
  }

  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown', modifiers })
  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp', modifiers })
}

async function openMaskMenu(driver) {
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the more menu')

  const tagged = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Tools')
    if (item === undefined) return false
    item.dataset.e2eSubmenu = 'tools'
    return true
  })()`)

  if (!tagged) {
    throw new Error('The more menu has no Tools submenu')
  }

  await driver.hover('[data-e2e-submenu="tools"]')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask')`,
    WAIT_MS,
    'the Tools submenu mask item',
  )

  const taggedMask = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Mask')
    if (item === undefined) return false
    item.dataset.e2eMaskItem = 'true'
    return true
  })()`)

  if (!taggedMask) {
    throw new Error('The Tools submenu has no mask item')
  }

  await driver.mouseClick('[data-e2e-mask-item="true"]')

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
  // The menu layer lingers through its exit. Escape would dismiss it, not the editor.
  await driver.waitFor(
    `!window.__e2e.exists('[role="menu"]') && !window.__e2e.exists('[role="menuitem"]')`,
    WAIT_MS,
    'the more menu to close',
  )
}

async function openMaskEditor(context) {
  const { driver, server, width } = context
  const { record, output } = await seedMaskImage(server, width)
  const tile = tileOf(output.id)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tile)})`,
    WAIT_MS,
    'the seeded image tile',
  )

  await driver.mouseClick(tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')

  const viewerSize = await driver.evaluate(`(() => {
    const node = document.querySelector('[role="dialog"]')
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { width: rect.width, height: rect.height }
  })()`)

  await driver.clickLabel('Close')
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the image viewer to close',
  )

  await driver.mouseClick(`${tile} [aria-label="More actions"]`)
  await openMaskMenu(driver)

  return { record, output, tile, viewerSize }
}

async function paintStatistics(driver) {
  await sleep(100)

  const samples = await driver.evaluate(
    `performance.getEntriesByName('mask-paint').map((entry) => entry.duration)`,
  )

  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error('The drag recorded no mask paint samples')
  }

  const sorted = samples.slice().sort((left, right) => {
    return left - right
  })
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]

  return { p95, max: sorted[sorted.length - 1], count: sorted.length }
}

async function paintStroke(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  await driver.evaluate(`performance.clearMeasures('mask-paint')`)

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.25
  const steps = 90

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= steps; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / steps,
      y: startY + Math.sin((step / steps) * Math.PI * 2) * rect.height * 0.03,
      button: 'left',
      buttons: 1,
    })
    await sleep(2000 / steps)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  return paintStatistics(driver)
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

async function segmentBoxDrag(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.25
  const startY = rect.y + rect.height * 0.25
  const endX = rect.x + rect.width * 0.7
  const endY = rect.y + rect.height * 0.7

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 8; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 8,
      y: startY + ((endY - startY) * step) / 8,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: endY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function waitSignature(driver, expected, message) {
  await driver.waitFor(`${signatureOf()} === ${JSON.stringify(expected)}`, WAIT_MS, message)
}

/**
 * A completed mask run is attached, so the visible list hides it. Follow it
 * through the active list to learn its id, then read it by id.
 */
async function waitForMaskedRun(server) {
  return waitForMaskedRunMatching(server, () => {
    return true
  })
}

async function waitForMaskedRunMatching(server, matches) {
  const deadline = Date.now() + WAIT_MS
  let runId = null

  while (Date.now() < deadline) {
    if (isNil(runId)) {
      const active = await server.api('/api/images?active=1')
      const running = (active.items ?? []).find((entry) => {
        return (entry.input?.maskMode?.regions ?? []).length > 0 && matches(entry)
      })

      if (running !== undefined) {
        runId = running.id
      }
    }

    if (!isNil(runId)) {
      const page = await server.api(`/api/images?ids=${encodeURIComponent(runId)}`)
      const record = (page.items ?? []).find((entry) => {
        return entry.status === 'completed'
      })

      if (record !== undefined) {
        return record
      }
    }

    await sleep(500)
  }

  throw new Error('No masked run record')
}

async function stableVersionCount(server, recordId) {
  const deadline = Date.now() + WAIT_MS
  let previous = -1
  let stable = 0

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`)
    const count = stack.versions.length

    if (count === previous) {
      stable += 1

      if (stable >= 3) {
        return count
      }
    } else {
      stable = 0
    }

    previous = count
    await sleep(200)
  }

  throw new Error(`The version count never settled: ${String(previous)}`)
}

const ASPECT_WIDTHS = [1440, 2560]
const ASPECT_ROOTS = new Map()

for (const width of ASPECT_WIDTHS) {
  ASPECT_ROOTS.set(width, await buildMaskAspectRoot(width))
}

function aspectRootFor(width) {
  const root = ASPECT_ROOTS.get(width)

  if (root === undefined) {
    throw new Error(`No mask aspect root for ${String(width)}`)
  }

  return root
}

function aspectServerEnv(width) {
  const root = aspectRootFor(width)

  return { E2E_MOCK_IMAGE_FIXTURE: root.modelFile, DEMO_FIXTURES: root.fixturesFile }
}

async function openMaskForRecord(context, record) {
  const { driver } = context
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The source has no saved output')
  }

  const tile = tileOf(output.id)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the source tile')
  await driver.mouseClick(tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await driver.clickLabel('Close')
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the image viewer to close',
  )
  await driver.mouseClick(`${tile} [aria-label="More actions"]`)
  await openMaskMenu(driver)
}

async function waitForMaskedRunOf(server, recordId) {
  return waitForMaskedRunMatching(server, (entry) => {
    return entry.input?.maskSourceRecordId === recordId
  })
}

async function fetchMedia(server, refPath) {
  const url = `${server.baseUrl}/api/media/${refPath}`

  try {
    return await fetchRetry({
      url,
      init: { headers: { cookie: `upai_session=${server.token}` } },
    })
  } catch (error) {
    throw requestError({ method: 'GET', url, error })
  }
}

async function mediaBytes(server, ref) {
  const encoded = ref.split('/').map(encodeURIComponent).join('/')
  const response = await fetchMedia(server, encoded)

  if (!response.ok) {
    throw new Error(`Media ${ref} failed with ${String(response.status)}`)
  }

  return Buffer.from(await response.arrayBuffer())
}

function countYellow(image) {
  let count = 0

  for (let index = 0; index < image.data.length; index += 4) {
    const red = image.data[index] ?? 0
    const green = image.data[index + 1] ?? 0
    const blue = image.data[index + 2] ?? 0

    if (red > 150 && green > 140 && blue < 120) {
      count += 1
    }
  }

  return count
}

function meanLuminance(image, fromRow, toRow) {
  let total = 0
  let count = 0

  for (let y = fromRow; y < toRow; y += 1) {
    for (let x = 0; x < image.info.width; x += 1) {
      const offset = (y * image.info.width + x) * 4

      total +=
        ((image.data[offset] ?? 0) +
          (image.data[offset + 1] ?? 0) +
          (image.data[offset + 2] ?? 0)) /
        3
      count += 1
    }
  }

  return count === 0 ? 0 : total / count
}

/**
 * A 7:3 source and a 16:9 padded model. The mask edit maps the model back onto
 * the source frame, so the yellow marker keeps its source size. The old contain
 * into the area box would shrink the whole scene and leave a few marker pixels.
 */
async function maskAspectCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, MASK_ASPECT_SOURCE_PROMPT, { aspectRatio: '21:9' })
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The source has no saved output')
  }

  if (output.width !== 1568 || output.height !== 672) {
    throw new Error(`The source is ${String(output.width)}x${String(output.height)}`)
  }

  try {
    await openMaskForRecord(context, record)
    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') !== 'empty'`,
      WAIT_MS,
      'the mask buffer',
    )

    for (let step = 0; step < 10; step += 1) {
      await driver.pressKey(']', 'BracketRight')
    }

    await paintStroke(driver)
    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    const run = await waitForMaskedRunOf(server, record.id)

    if ((run.input?.maskMode?.regions ?? []).length === 0) {
      throw new Error('The masked run lost its regions')
    }

    await stableVersionCount(server, record.id)

    const stack = await server.api(`/api/edits/${record.id}`)
    const edit = stack.versions.find((version) => {
      return version.toolId === 'mask' && version.hidden !== true
    })

    if (edit === undefined) {
      throw new Error('The record gained no Mask edit version')
    }

    if (edit.width !== 1568 || edit.height !== 672) {
      throw new Error(`The Mask edit is ${String(edit.width)}x${String(edit.height)}`)
    }

    const full = stack.versions.find((version) => {
      return version.label === 'Raw model output'
    })

    if (full === undefined) {
      throw new Error('The record gained no Raw model output version')
    }

    if (full.width !== 1568 || full.height !== 672) {
      throw new Error(`The Raw model output is ${String(full.width)}x${String(full.height)}`)
    }

    const rawImage = await sharp(await mediaBytes(server, full.file))
      .raw()
      .toBuffer({ resolveWithObject: true })
    const topBand = meanLuminance(rawImage, 0, Math.floor(rawImage.info.height * 0.08))

    if (topBand < 8) {
      throw new Error(`The Raw model output kept a black bar (mean ${String(topBand)})`)
    }

    const editImage = await sharp(await mediaBytes(server, edit.file))
      .raw()
      .toBuffer({ resolveWithObject: true })
    const marker = countYellow(editImage)

    if (marker < 2000) {
      throw new Error(`The Mask edit kept ${String(marker)} marker pixels, a miniature`)
    }

    console.log(
      `mask-aspect ${String(width)}: source 1568x672, full ${String(full.width)}x${String(full.height)}, marker ${String(marker)}px`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function maskViewerEntry(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e mask viewer ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
    WAIT_MS,
    'the seeded image tile',
  )

  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await driver.click('[role="dialog"] [aria-label="Tools"]')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask')`,
    WAIT_MS,
    'the viewer Tools mask item',
  )
  await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Mask')
    if (item === undefined) return false
    item.dataset.e2eMaskEntry = 'true'
    return true
  })()`)
  await driver.mouseClick('[data-e2e-mask-entry="true"]')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-picker] [aria-pressed]')`,
    WAIT_MS,
    'the mask media picker',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `mask-viewer-entry-${String(width)}`,
  })
}

async function maskCase(context) {
  const { driver, server, width } = context
  const { record, output, tile, viewerSize } = await openMaskEditor(context)

  try {
    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') !== 'empty'`,
      WAIT_MS,
      'the mask buffer',
    )

    const renderer = await driver.evaluate(
      `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskRenderer ?? null`,
    )

    if (renderer !== 'main') {
      throw new Error(`The mask renderer is ${String(renderer)}, expected the main-thread painter`)
    }

    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-mask-image] img')
        return image !== null && image.complete && image.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the mask stage image',
    )

    // RetryImage fades in over 150ms. Wait it out so the stage pixels are the image.
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-mask-image] img')
        return image !== null && getComputedStyle(image).opacity === '1'
      })()`,
      WAIT_MS,
      'the mask stage image to finish fading in',
    )

    const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

    if (rect === null) {
      throw new Error('The mask canvas has no rect')
    }

    const before = await captureViewport(driver)
    const expectedImage = await imageColor(server, output)
    const center = stagePixel(before, rect, 0.5, 0.5)
    // The stage keeps a 16px inset. Sample the padding just left of the image.
    const backdrop = absolutePixel(before, rect.x - 8, rect.y + rect.height * 0.5)
    const matchFraction = matchingFraction(before, rect, expectedImage, IMAGE_TOLERANCE)
    const SAMPLE_X = [0.3, 0.35, 0.4, 0.45]
    const strokeBefores = SAMPLE_X.map((x) => {
      return stagePixel(before, rect, x, 0.3)
    })
    let strokeBefore = strokeBefores[0]
    let stroke = strokeBefore

    if (channelDistance(center, expectedImage) > IMAGE_TOLERANCE) {
      throw new Error(
        `The mask stage center is ${JSON.stringify(center)}, expected ${JSON.stringify(expectedImage)}`,
      )
    }

    if (channelDistance(backdrop, expectedImage) <= IMAGE_TOLERANCE) {
      throw new Error(`The mask stage backdrop matches the image: ${JSON.stringify(backdrop)}`)
    }

    if (matchFraction < MATCH_FRACTION) {
      throw new Error(`Only ${matchFraction.toFixed(2)} of the stage matches the image`)
    }

    const maskSize = await driver.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(MASK_EDITOR)})
      const node = root?.closest('[role="dialog"]')
      if (node === null || node === undefined) return null
      const rect = node.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })()`)

    if (maskSize === null || viewerSize === null) {
      throw new Error('The preview and mask dialogs are not both present')
    }

    if (
      Math.abs(maskSize.width - viewerSize.width) > 2 ||
      Math.abs(maskSize.height - viewerSize.height) > 2
    ) {
      throw new Error(
        `The mask stage differs from the preview: ${JSON.stringify({ mask: maskSize, viewer: viewerSize })}`,
      )
    }

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-actions]')`,
      WAIT_MS,
      'the mask action bar',
    )

    const actions = await driver.evaluate(
      `document.querySelector('[data-mask-actions]')?.innerText ?? ''`,
    )

    if (
      !actions.includes('Cancel') ||
      !actions.includes('Apply') ||
      !actions.includes('Export mask')
    ) {
      throw new Error(`The mask action bar is ${JSON.stringify(actions)}`)
    }

    const initial = await driver.evaluate(signatureOf())
    const initialSize = await driver.evaluate(sizeOf())

    await driver.clickText('Segment')
    await segmentBoxDrag(driver)
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(initial)}`,
      WAIT_MS,
      'the box-only segment result',
    )

    const boxed = await driver.evaluate(signatureOf())

    await segmentClick(driver)
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(boxed)}`,
      WAIT_MS,
      'the mock segment result',
    )

    const segmented = await driver.evaluate(signatureOf())

    await driver.clickText('Brush')
    const drag = await paintStroke(driver)
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(segmented)}`,
      WAIT_MS,
      'the painted mask overlay',
    )

    console.log(
      `mask drag ${String(width)}: p95 ${drag.p95.toFixed(2)} ms, max ${drag.max.toFixed(2)} ms, ${String(drag.count)} samples`,
    )

    const painted = await driver.evaluate(signatureOf())
    const expectedTint = tinted(expectedImage)

    // The tint half of the sample is a composite of the mask canvas over the stage
    // image. The stage thumb reloads and the canvas repaints after an edit, so a
    // frame read too early shows the mask tint over a stale base. Wait for the
    // image to be opaque and the canvas to carry the tint at the sample points,
    // the real painted condition, before reading the pixels.
    await driver.waitFor(
      `(() => {
        const image = document.querySelector('[data-mask-image] img')
        if (image === null || image.complete !== true || getComputedStyle(image).opacity !== '1') {
          return false
        }
        const canvas = document.querySelector(${JSON.stringify(CANVAS_PIXELS)})
        if (canvas === null) return false
        const context = canvas.getContext('2d')
        if (context === null) return false
        return ${JSON.stringify(SAMPLE_X)}.some((x) => {
          const px = Math.floor(x * canvas.width)
          const py = Math.floor(0.3 * canvas.height)
          return context.getImageData(px, py, 1, 1).data[3] > 0
        })
      })()`,
      WAIT_MS,
      'the mask tint to paint at the sample points',
    )

    const sample = await captureViewport(driver)
    let isPainted = false

    for (const [index, x] of SAMPLE_X.entries()) {
      const value = stagePixel(sample, rect, x, 0.3)
      const beforeValue = strokeBefores[index]

      if (beforeValue === undefined) {
        continue
      }

      if (
        channelDistance(value, expectedTint) <= TINT_TOLERANCE &&
        channelDistance(value, beforeValue) >= TINT_CHANGE
      ) {
        stroke = value
        strokeBefore = beforeValue
        isPainted = true

        break
      }
    }

    if (!isPainted) {
      throw new Error(
        `The painted tint is ${JSON.stringify(strokeBefores)}, expected ${JSON.stringify(expectedTint)}`,
      )
    }

    if (width === 1280) {
      const shot = await driver.captureScreenshot('mask-fixed')
      const reportDir = path.join(os.tmpdir(), 'unplatform-ai-report')
      const reportFile = path.join(reportDir, 'mask-fixed.png')

      await fs.mkdir(reportDir, { recursive: true })
      await fs.copyFile(shot, reportFile)
      console.log(`# screenshot ${reportFile}`)
    }

    await driver.pressKey('i', 'KeyI')
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(painted)}`,
      WAIT_MS,
      'the inverted mask',
    )

    const inverted = await driver.evaluate(signatureOf())

    await pressModified(driver, UNDO_MODIFIERS)
    await waitSignature(driver, painted, 'the first undo to return to the painted mask')

    await pressModified(driver, UNDO_MODIFIERS)
    await waitSignature(driver, initial, 'the second undo to clear the painted mask')

    await pressModified(driver, REDO_MODIFIERS)
    await waitSignature(driver, painted, 'redo to restore the painted mask')

    await driver.pressKey(']', 'BracketRight')
    await driver.waitFor(
      `${sizeOf()} > ${String(initialSize)}`,
      WAIT_MS,
      'the brush size key to grow the brush',
    )

    const grownSize = await driver.evaluate(sizeOf())

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (stack.versions.length !== 1) {
      throw new Error(`Apply added a version: ${String(stack.versions.length)}`)
    }

    if (cover === undefined || (cover.masks?.length ?? 0) === 0) {
      throw new Error(`The mask cover has no mask set: ${JSON.stringify(cover)}`)
    }

    const maskUrl = cover.masks[0].split('/').map(encodeURIComponent).join('/')
    const maskResponse = await fetchMedia(server, maskUrl)

    if (!maskResponse.ok) {
      throw new Error(`Media ${maskUrl} failed with ${String(maskResponse.status)}`)
    }

    const maskBytes = await sharp(Buffer.from(await maskResponse.arrayBuffer()))
      .raw()
      .toBuffer()
    let maskMax = 0

    for (const value of maskBytes) {
      maskMax = Math.max(maskMax, value)
    }

    if (maskMax === 0) {
      throw new Error('The applied mask is empty')
    }

    const imageRecord = await server.api(`/api/images/${record.id}`)

    if (imageRecord.edits?.count !== 1) {
      throw new Error(`The mask summary is ${JSON.stringify(imageRecord.edits)}`)
    }

    // The painted area has no reference, so it needs a description first.
    await fillMaskAreaText(driver, 'make it natural')

    await clickGenerate(driver)

    const runRecord = await waitForMaskedRun(server)

    if ((runRecord.input?.maskMode?.regions ?? []).length === 0) {
      throw new Error('The masked run lost its regions')
    }

    // The masked run can append a version after the record appears. Let the stack settle.
    const versionsBefore = await stableVersionCount(server, record.id)

    // The run is attached to the source, so it adds no tile and the grid does not shift.
    // The run toast sits over the top-right tile menu until it clears.
    await driver.waitFor(
      `window.__e2e.all('[data-sonner-toast]').length === 0`,
      WAIT_MS,
      'the run toast to clear',
    )

    await driver.mouseClick(`${tile} [aria-label="More actions"]`)
    // The tile Mask action reopens on the same primary, so it does not confirm a replacement.
    await openMaskMenu(driver)

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to cancel on Escape',
    )

    const afterStack = await server.api(`/api/edits/${record.id}`)

    if (afterStack.versions.length !== versionsBefore) {
      throw new Error(`Escape created a version: ${String(afterStack.versions.length)}`)
    }

    console.log(
      `mask ${String(width)}: renderer ${String(renderer)}, stage ${String(maskSize.width)}x${String(maskSize.height)}, ` +
        `image ${JSON.stringify(expectedImage)} center ${JSON.stringify(center)} backdrop ${JSON.stringify(backdrop)} match ${matchFraction.toFixed(3)}, ` +
        `stroke ${JSON.stringify(strokeBefore)}->${JSON.stringify(stroke)}, tint ${JSON.stringify(expectedTint)}, ` +
        `size ${String(initialSize)}->${String(grownSize)}, painted ${painted}, inverted ${inverted}, applied mask set, masked run`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/server/tools/mask/**',
  'src/server/providers/mock/**',
]

export const maskCases = [
  {
    name: 'tools/mask',
    run: maskCase,
  },
  {
    name: 'tools/mask-viewer-entry',
    run: maskViewerEntry,
  },
  {
    name: 'tools/mask-aspect',
    run: maskAspectCase,
    serverEnv: aspectServerEnv,
    storageRoot: (width) => aspectRootFor(width).storageRoot,
  },
]
