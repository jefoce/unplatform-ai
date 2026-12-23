import path from 'node:path'

import sharp from 'sharp'

import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import {
  clickGenerate,
  confirmDialog,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage, waitRecord } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const STAGE = '[data-mask-stage]'
const AREA = '[data-mask-area-rect]'
const MOVE = `${AREA} [data-mask-area-number]`
const TEXT_BUTTON = `${AREA} [data-mask-area-text]`
const TEXT_FIELD = '[aria-label="Text for area 1"]'
const REFERENCE_BLEND_TEXT = 'blend in the reference naturally, match light and perspective'
const MAIN_CANVAS = '[data-mask-canvas] canvas'
const IMAGE_BOX = '[data-mask-image-box]'
const ADD_LAYER = '[data-mask-add-layer]'
const LAYER_ROW = '[data-mask-layer-row]'
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

const DRAFT_STATE = `(() => {
  const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
  return raw === null ? null : (JSON.parse(raw).state ?? null)
})()`

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function deleteRecord(server, id) {
  await server.api(`/api/images/${id}`, { method: 'DELETE' })
}

async function openEditor(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e mask editor ${String(width)}`)

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
  await setPrompt(driver, 'replace the sky')
  await driver.clickLabel('Mask')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    15_000,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    10_000,
    'the mask reference card',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )

  return record
}

async function dragOnCanvas(driver, from, to, steps = 16) {
  const startX = from.x
  const startY = from.y
  const endX = to.x
  const endY = to.y

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: startX,
    y: startY,
    button: 'none',
    buttons: 0,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= steps; step += 1) {
    const ratio = step / steps
    const x = startX + (endX - startX) * ratio
    const y = startY + (endY - startY) * ratio

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y,
      button: 'left',
      buttons: 1,
    })
    await sleep(16)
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

async function createRectArea(driver) {
  // The Rectangle tool paints into the active area. A rect area comes from a
  // reference tile, so drop the empty base layer and add the tile as area 1.
  await driver.click('[aria-label="Delete layer 1"]')
  await confirmDialog(driver, 'Delete layer?', 'Delete')
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
    15_000,
    'a mask picker tile',
  )
  await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(AREA)})`, WAIT_MS, 'the rect area')
}

async function imageBoxRect(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(IMAGE_BOX)})`)

  if (rect === null || rect.width < 200 || rect.height < 200) {
    throw new Error(`The mask image box is ${JSON.stringify(rect)}`)
  }

  return rect
}

async function paintBand(driver) {
  const box = await imageBoxRect(driver)
  const y = box.y + box.height * 0.78

  await driver.clickText('Brush')
  await dragOnCanvas(
    driver,
    { x: box.x + box.width * 0.16, y },
    { x: box.x + box.width * 0.62, y },
    24,
  )
}

async function eraseBand(driver, xFraction) {
  const box = await imageBoxRect(driver)
  const x = box.x + box.width * xFraction
  const top = box.y + box.height * 0.7
  const bottom = box.y + box.height * 0.86

  await driver.clickText('Erase')
  await dragOnCanvas(driver, { x, y: top }, { x, y: bottom }, 12)
}

async function selectLayer(driver, index) {
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(LAYER_ROW)})[${String(index)}] !== undefined`,
    WAIT_MS,
    `the mask layer ${String(index)} row`,
  )

  const areaId = await driver.evaluate(
    `document.querySelectorAll(${JSON.stringify(LAYER_ROW)})[${String(index)}]?.dataset.areaId`,
  )

  if (typeof areaId !== 'string' || areaId === '') {
    throw new Error(`The mask layer ${String(index)} is missing`)
  }

  await driver.click(`${LAYER_ROW}[data-area-id="${areaId}"]`)
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(LAYER_ROW)})[${String(index)}]?.dataset.selected === 'true'`,
    WAIT_MS,
    `the mask layer ${String(index)} selection`,
  )
}

async function captureDpr2(params) {
  const { driver, width, height, name } = params

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
  await driver.setViewport(width, height)
  await driver.waitFor('window.devicePixelRatio === 1', WAIT_MS, 'the DPR 1 viewport')
}

async function maskPixels(driver) {
  const dataUrl = await canvasData(driver)
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  const decoded = await sharp(Buffer.from(base64, 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true })

  return decoded
}

function enabledMaskOf(decoded) {
  const { data, info } = decoded

  if (info.channels !== 4) {
    throw new Error(`The mask PNG has ${String(info.channels)} channels, wanted RGBA`)
  }

  const enabled = new Uint8Array(info.width * info.height)
  let count = 0
  let sumX = 0
  let sumY = 0

  for (let index = 0; index < enabled.length; index += 1) {
    if (data[index * 4 + 3] === 0) {
      continue
    }

    enabled[index] = 1
    count += 1
    const x = index % info.width
    sumX += x
    sumY += (index - x) / info.width
  }

  return {
    enabled,
    count,
    width: info.width,
    height: info.height,
    cx: count === 0 ? 0 : sumX / count,
    cy: count === 0 ? 0 : sumY / count,
  }
}

function removedPixels(pre, post) {
  const enabled = new Uint8Array(pre.enabled.length)
  let count = 0
  let sumX = 0
  let sumY = 0

  for (let index = 0; index < enabled.length; index += 1) {
    if (pre.enabled[index] === 0 || post.enabled[index] !== 0) {
      continue
    }

    enabled[index] = 1
    count += 1
    const x = index % pre.width
    sumX += x
    sumY += (index - x) / pre.width
  }

  return {
    enabled,
    count,
    width: pre.width,
    height: pre.height,
    cx: count === 0 ? 0 : sumX / count,
    cy: count === 0 ? 0 : sumY / count,
  }
}

function overlapOf(left, right) {
  let intersection = 0
  let union = 0

  for (let index = 0; index < left.enabled.length; index += 1) {
    const hasLeft = left.enabled[index] === 1
    const hasRight = right.enabled[index] === 1

    if (hasLeft && hasRight) {
      intersection += 1
    }

    if (hasLeft || hasRight) {
      union += 1
    }
  }

  return union === 0 ? 1 : intersection / union
}

function assertMaskMatch(left, right, label) {
  if (left.width !== right.width || left.height !== right.height) {
    throw new Error(
      `${label}: mask sizes ${String(left.width)}x${String(left.height)} and ${String(right.width)}x${String(right.height)} differ`,
    )
  }

  const iou = overlapOf(left, right)
  const drift = Math.max(Math.abs(left.cx - right.cx), Math.abs(left.cy - right.cy))

  if (iou < 0.98 || drift > 1) {
    throw new Error(
      `${label}: IoU ${iou.toFixed(4)} and centroid drift ${drift.toFixed(2)} image px`,
    )
  }

  return { iou, drift }
}

async function canvasData(driver) {
  return driver.evaluate(
    `document.querySelector(${JSON.stringify(MAIN_CANVAS)})?.toDataURL('image/png') ?? ''`,
  )
}

async function handleGeometry(driver) {
  return driver.evaluate(`(() => {
    const area = document.querySelector(${JSON.stringify(AREA)})
    if (area === null) return null
    const rect = area.getBoundingClientRect()
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    const anchors = {
      nw: { x: rect.left, y: rect.top },
      n: { x: center.x, y: rect.top },
      ne: { x: rect.right, y: rect.top },
      e: { x: rect.right, y: center.y },
      se: { x: rect.right, y: rect.bottom },
      s: { x: center.x, y: rect.bottom },
      sw: { x: rect.left, y: rect.bottom },
      w: { x: rect.left, y: center.y },
    }
    const handles = [...area.querySelectorAll('[data-handle]')].map((node) => {
      const handle = node.getBoundingClientRect()
      return {
        key: node.dataset.handle,
        x: handle.left + handle.width / 2,
        y: handle.top + handle.height / 2,
      }
    })
    const border = getComputedStyle(area.firstElementChild ?? area)
    return {
      rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      anchors,
      handles,
      radius: border.borderTopLeftRadius,
    }
  })()`)
}

function assertHandles(label, geometry) {
  if (geometry === null) {
    throw new Error(`${label}: the area is missing`)
  }

  if (geometry.radius !== '0px') {
    throw new Error(`${label}: the area radius is ${geometry.radius}`)
  }

  if (geometry.handles.length !== 8) {
    throw new Error(`${label}: ${String(geometry.handles.length)} handles`)
  }

  for (const handle of geometry.handles) {
    const anchor = geometry.anchors[handle.key]

    if (anchor === undefined) {
      throw new Error(`${label}: unknown handle ${String(handle.key)}`)
    }

    const drift = Math.max(Math.abs(handle.x - anchor.x), Math.abs(handle.y - anchor.y))

    if (drift > 0.5) {
      throw new Error(`${label}: handle ${String(handle.key)} is ${drift.toFixed(2)} px off`)
    }
  }
}

async function zoomTo(driver, label) {
  await driver.click(label)
  await sleep(180)
}

async function measureAtZoom(driver, name, zoomLabel) {
  if (zoomLabel !== undefined) {
    await zoomTo(driver, zoomLabel)
  }

  const percent = await driver.evaluate(
    `document.querySelector(${JSON.stringify(STAGE)})?.querySelector('[aria-live="polite"]')?.textContent ?? ''`,
  )

  assertHandles(`${name} ${percent}`, await handleGeometry(driver))

  return percent
}

async function areaRect(driver) {
  return driver.evaluate(`window.__e2e.rect(${JSON.stringify(AREA)})`)
}

async function promptDraft(driver) {
  return driver.evaluate(DRAFT_STATE)
}

async function newGeneration(server, knownIds) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const sent = (await server.api('/api/images')).items.find((item) => {
      return !knownIds.has(item.id)
    })

    if (sent !== undefined) {
      return sent
    }

    await sleep(100)
  }

  return undefined
}

async function openTextPopover(driver) {
  await driver.mouseClick(TEXT_BUTTON)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(TEXT_FIELD)})`,
    WAIT_MS,
    'the area text field',
  )
}

async function setAreaText(driver, text) {
  const changed = await driver.evaluate(`(() => {
    const field = document.querySelector(${JSON.stringify(TEXT_FIELD)})
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set

    if (field === null || setter === undefined) {
      return false
    }

    setter.call(field, ${JSON.stringify(text)})
    field.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)

  if (!changed) {
    throw new Error('Could not set the area text field')
  }
}

async function typePrompt(driver, text) {
  await openTextPopover(driver)
  // The reference default fills the field, so a custom entry replaces it.
  await setAreaText(driver, text)
  await driver.pressKey('Escape', 'Escape')
}

async function typeAreaText(driver, number, text) {
  const button = `[aria-label="Edit text for area ${String(number)}"]`
  const field = `[aria-label="Text for area ${String(number)}"]`

  await driver.mouseClick(button)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(field)})`,
    WAIT_MS,
    `the area ${String(number)} text field`,
  )
  await driver.typeInto(field, text)
  await driver.pressKey('Escape', 'Escape')
}

async function applyEditor(driver) {
  await driver.clickText('Apply')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor to close',
  )
}

async function reopenEditor(driver) {
  await driver.clickLabel('Open mask')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor to reopen',
  )
}

async function editorAreasCase(context) {
  const { driver, server } = context
  let record = null

  try {
    record = await openEditor(context)
    await createRectArea(driver)

    const current = await measureAtZoom(driver, 'zoom')
    await measureAtZoom(driver, 'zoom in', '[aria-label="Zoom in"]')
    await measureAtZoom(driver, 'zoom in again', '[aria-label="Zoom in"]')
    await measureAtZoom(driver, 'zoom out', '[aria-label="Zoom out"]')
    await measureAtZoom(driver, 'zoom out again', '[aria-label="Zoom out"]')
    await measureAtZoom(driver, 'fit', '[aria-label="Fit to screen"]')

    const group = await driver.evaluate(`(() => {
      const move = document.querySelector(${JSON.stringify(MOVE)})
      const text = document.querySelector(${JSON.stringify(TEXT_BUTTON)})
      if (move === null || text === null) return null
      const surface = move.closest('.glass-control')
      const area = document.querySelector(${JSON.stringify(AREA)})
      const handle = area?.querySelector('[data-handle="nw"]')
      if (surface === null || area === null || handle === null || handle === undefined) return null
      const rectOf = (node) => {
        const rect = node.getBoundingClientRect()
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom }
      }
      const textRect = text.getBoundingClientRect()
      const hit = document.elementFromPoint(
        textRect.x + textRect.width / 2,
        textRect.y + textRect.height / 2,
      )
      return {
        moveLabel: move.getAttribute('aria-label'),
        textLabel: text.getAttribute('aria-label'),
        textState: text.dataset.maskAreaText,
        textWidth: textRect.width,
        textHeight: textRect.height,
        textHit: hit === text || text.contains(hit),
        isGlass: surface !== null,
        moveCursor: getComputedStyle(move).cursor,
        textCursor: getComputedStyle(text).cursor,
        surface: rectOf(surface),
        area: rectOf(area),
        handle: rectOf(handle),
      }
    })()`)

    if (group === null) {
      throw new Error('The area control group is missing')
    }

    if (group.moveLabel !== 'Move area 1' || group.textLabel !== 'Edit text for area 1') {
      throw new Error(`The area control names are ${JSON.stringify(group)}`)
    }

    if (!group.isGlass || group.moveCursor !== 'move' || group.textCursor !== 'pointer') {
      throw new Error(`The area control style is ${JSON.stringify(group)}`)
    }

    if (group.textState !== 'add' || group.textWidth < 18 || group.textHeight < 18) {
      throw new Error(`The text button add state is ${JSON.stringify(group)}`)
    }

    if (!group.textHit) {
      throw new Error('The text button is covered at its center')
    }

    await openTextPopover(driver)
    const defaultText = await driver.evaluate(
      `(() => {
        const field = document.querySelector(${JSON.stringify(TEXT_FIELD)})
        return { value: field?.value ?? '', placeholder: field?.placeholder ?? '' }
      })()`,
    )

    if (defaultText.value !== REFERENCE_BLEND_TEXT || defaultText.placeholder !== '') {
      throw new Error(`The reference area text field is ${JSON.stringify(defaultText)}`)
    }

    await driver.pressKey('Escape', 'Escape')

    await driver.clickText('Brush')
    await driver.hover(MOVE)
    await driver.waitFor(
      `(() => {
        const ring = document.querySelector('[data-mask-brush-cursor]')
        return ring === null || Number.parseFloat(getComputedStyle(ring).opacity) < 0.5
      })()`,
      WAIT_MS,
      'the brush ring hidden over the area controls',
    )

    const ringState = await driver.evaluate(`(() => {
      const ring = document.querySelector('[data-mask-brush-cursor]')
      if (ring === null) return null
      return { opacity: Number.parseFloat(getComputedStyle(ring).opacity) }
    })()`)

    console.log(`# brush ring over area controls ${JSON.stringify(ringState)}`)

    const beforeControlClick = await canvasData(driver)

    await driver.mouseClick(MOVE)
    await sleep(120)

    const afterControlClick = await canvasData(driver)

    if (beforeControlClick !== afterControlClick) {
      throw new Error('A click on the area control painted the mask')
    }

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'p42-area-controls-brush-after',
    })

    if (group.surface.right > group.handle.x + 0.5 || group.surface.bottom > group.handle.y + 0.5) {
      throw new Error(
        `The control group ${JSON.stringify(group.surface)} covers the top-left handle ${JSON.stringify(group.handle)}`,
      )
    }

    console.log(
      `mask-editor: control ${JSON.stringify(group.surface)} clears nw handle ${JSON.stringify(group.handle)}`,
    )

    const beforeMove = await areaRect(driver)
    const moveBox = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(MOVE)})`)

    if (beforeMove === null || moveBox === null) {
      throw new Error('The move handle has no rect')
    }

    await dragOnCanvas(
      driver,
      { x: moveBox.x + moveBox.width / 2, y: moveBox.y + moveBox.height / 2 },
      { x: moveBox.x + moveBox.width / 2 + 24, y: moveBox.y + moveBox.height / 2 + 18 },
      8,
    )

    const afterMove = await areaRect(driver)

    if (afterMove === null) {
      throw new Error('The area disappeared after the move')
    }

    if (
      Math.abs(afterMove.x - beforeMove.x - 24) > 2 ||
      Math.abs(afterMove.y - beforeMove.y - 18) > 2
    ) {
      throw new Error(
        `The area moved from ${JSON.stringify(beforeMove)} to ${JSON.stringify(afterMove)}`,
      )
    }

    const beforeText = await promptDraft(driver)

    await typePrompt(driver, 'make it blue')

    const afterText = await promptDraft(driver)

    if (afterText?.prompt !== beforeText?.prompt) {
      throw new Error('The prompt bar changed before Apply')
    }

    if (afterText?.maskDoc?.areas?.[0]?.prompt === 'make it blue') {
      throw new Error('The committed area text changed before Apply')
    }

    const filledState = await driver.evaluate(
      `document.querySelector(${JSON.stringify(TEXT_BUTTON)})?.dataset.maskAreaText`,
    )

    if (filledState !== 'filled') {
      throw new Error(`The text button filled state is ${JSON.stringify(filledState)}`)
    }

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-editor-controls',
    })

    await driver.click(ADD_LAYER)
    await driver.waitFor(
      `document.querySelectorAll(${JSON.stringify(LAYER_ROW)}).length === 2`,
      WAIT_MS,
      'the brush layer',
    )
    await selectLayer(driver, 1)

    await paintBand(driver)
    await typeAreaText(driver, 2, 'make it natural')

    const preErase = enabledMaskOf(await maskPixels(driver))

    if (preErase.count === 0) {
      throw new Error('The brush band painted no mask pixels')
    }

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-editor-before-erase',
    })

    await eraseBand(driver, 0.2)

    const before = enabledMaskOf(await maskPixels(driver))
    const beforeSignature = await driver.evaluate(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature`,
    )
    const erasedPreview = removedPixels(preErase, before)

    if (erasedPreview.count < 200) {
      throw new Error(`The eraser removed ${String(erasedPreview.count)} mask pixels`)
    }

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-editor-after-erase',
    })

    await applyEditor(driver)
    await driver.waitFor(
      `(() => {
        const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
        if (raw === null) return false
        const state = JSON.parse(raw).state
        return typeof state?.prompt === 'string' && state.prompt.includes('make it blue')
      })()`,
      WAIT_MS,
      'the applied mask in the draft',
    )

    const applied = await promptDraft(driver)

    if (!String(applied?.prompt).includes('make it blue')) {
      throw new Error(`The applied prompt is ${JSON.stringify(applied?.prompt)}`)
    }

    if (applied?.maskDoc?.areas?.[0]?.prompt !== 'make it blue') {
      throw new Error(`The applied area text is ${JSON.stringify(applied?.maskDoc?.areas)}`)
    }

    await reopenEditor(driver)
    await selectLayer(driver, 1)
    await driver.waitFor(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature === ${JSON.stringify(beforeSignature)}`,
      WAIT_MS,
      'the applied mask canvas',
    )
    await driver.evaluate(
      `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
    )

    const after = enabledMaskOf(await maskPixels(driver))
    const erasedApplied = removedPixels(preErase, after)
    const erasedMatch = assertMaskMatch(erasedPreview, erasedApplied, 'erased region')
    const wholeMatch = assertMaskMatch(before, after, 'mask')

    console.log(
      `mask-editor: erased IoU ${erasedMatch.iou.toFixed(4)}, drift ${erasedMatch.drift.toFixed(2)} image px, mask IoU ${wholeMatch.iou.toFixed(4)}`,
    )

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-editor-after-apply',
    })

    const appliedCanvas = await canvasData(driver)
    const appliedSignature = await driver.evaluate(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature`,
    )
    const appliedRect = await areaRect(driver)

    await typePrompt(driver, 'discard me')
    await eraseBand(driver, 0.5)

    await driver.clickText('Cancel')
    await driver.waitFor(
      `[...document.querySelectorAll('[role="dialog"]')].some((node) => {
        return node.innerText.includes('Discard')
      })`,
      WAIT_MS,
      'the discard confirm',
    )
    await driver.clickText('Discard')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after discard',
    )

    const afterCancel = await promptDraft(driver)

    if (afterCancel?.prompt !== applied?.prompt) {
      throw new Error('Cancel changed the committed prompt')
    }

    await reopenEditor(driver)
    await selectLayer(driver, 1)
    await driver.waitFor(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature === ${JSON.stringify(appliedSignature)}`,
      WAIT_MS,
      'the restored mask canvas',
    )

    const restoredCanvas = await canvasData(driver)
    const restoredRect = await areaRect(driver)

    if (restoredCanvas !== appliedCanvas) {
      throw new Error('Cancel did not restore the committed mask')
    }

    if (JSON.stringify(restoredRect) !== JSON.stringify(appliedRect)) {
      throw new Error('Cancel did not restore the area position')
    }

    await openTextPopover(driver)
    await driver.waitFor(
      `(() => {
        const field = document.querySelector(${JSON.stringify(TEXT_FIELD)})
        return field !== null && field.selectionStart === field.value.length
      })()`,
      WAIT_MS,
      'the area text caret at the end',
    )
    const prefilled = await driver.evaluate(
      `(() => {
        const field = document.querySelector(${JSON.stringify(TEXT_FIELD)})
        return { value: field?.value ?? '', caret: field?.selectionStart ?? -1 }
      })()`,
    )

    if (prefilled.value !== 'make it blue' || prefilled.caret !== prefilled.value.length) {
      throw new Error(`The popover shows ${JSON.stringify(prefilled)}`)
    }

    await setAreaText(driver, '')
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(TEXT_BUTTON)})?.dataset.maskAreaText === 'add'`,
      WAIT_MS,
      'the area text button back to add',
    )
    await driver.pressKey('Escape', 'Escape')
    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after clearing the area text',
    )
    await driver.waitFor(
      `!String((${DRAFT_STATE})?.prompt ?? '').includes('make it blue')`,
      WAIT_MS,
      'the cleared area text gone from the prompt',
    )

    const reset = await promptDraft(driver)

    if (String(reset?.prompt).includes('make it blue')) {
      throw new Error(`The cleared area text stayed in the prompt ${JSON.stringify(reset?.prompt)}`)
    }

    if (reset?.maskDoc?.areas?.[0]?.prompt !== '') {
      throw new Error(`The cleared area text is ${JSON.stringify(reset?.maskDoc?.areas)}`)
    }

    const beforeIds = new Set(
      (await server.api('/api/images')).items.map((item) => {
        return item.id
      }),
    )

    await clickGenerate(driver)

    const sent = await newGeneration(server, beforeIds)

    if (sent === undefined) {
      throw new Error('No mock generation sent the default area text')
    }

    if (String(sent.input?.prompt ?? '').includes('make it blue')) {
      throw new Error(`The default area prompt is ${JSON.stringify(sent.input?.prompt)}`)
    }

    await waitRecord(
      server,
      '/api/images',
      sent.id,
      (record) => {
        return record.status === 'completed'
      },
      'completed mask run',
    )

    console.log(`mask-editor: area controls at ${current}, preview ${sent.id}`)
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

const PILL_OFFSET = 8

async function pillCorner(driver, selector) {
  const corner = await driver.evaluate(`(() => {
    const number = document.querySelector(${JSON.stringify(selector)})
    const surface = number?.closest('.glass-control')
    if (surface === null || surface === undefined) return null
    const rect = surface.getBoundingClientRect()
    return { right: rect.right, bottom: rect.bottom }
  })()`)

  if (corner === null) {
    throw new Error(`No pill for ${selector}`)
  }

  return corner
}

async function zoomScale(driver) {
  const label = await driver.evaluate(
    `document.querySelector(${JSON.stringify(STAGE)})?.querySelector('[aria-live="polite"]')?.textContent ?? ''`,
  )
  const scale = Number.parseFloat(label) / 100

  return Number.isFinite(scale) && scale > 0 ? scale : 1
}

async function stageTransform(driver) {
  return driver.evaluate(
    `document.querySelector('[data-mask-stage-content]')?.style.transform ?? ''`,
  )
}

async function canvasPointOutsideField(driver) {
  return driver.evaluate(`(() => {
    const content = document.querySelector('[data-mask-stage-content]')
    const field = document.querySelector(${JSON.stringify(TEXT_FIELD)})
    if (content === null) return null
    const box = content.getBoundingClientRect()
    const fieldRect = field?.getBoundingClientRect() ?? null
    const fractions = [[0.5, 0.5], [0.2, 0.8], [0.8, 0.8], [0.8, 0.2], [0.2, 0.2]]
    for (const [fx, fy] of fractions) {
      const x = box.left + box.width * fx
      const y = box.top + box.height * fy
      if (fieldRect !== null && x >= fieldRect.left && x <= fieldRect.right && y >= fieldRect.top && y <= fieldRect.bottom) continue
      const hit = document.elementFromPoint(x, y)
      if (hit !== null && hit.getAttribute('aria-label') === 'Mask canvas input') return { x, y }
    }
    return null
  })()`)
}

async function wheelAt(driver, point, params) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: point.x,
    y: point.y,
    deltaX: params.deltaX ?? 0,
    deltaY: params.deltaY ?? 0,
    modifiers: params.modifiers ?? 0,
  })
  await sleep(160)
}

function assertPillAt(label, corner, bounds, scale) {
  const offset = PILL_OFFSET * scale
  const dx = Math.abs(corner.right - (bounds.left - offset))
  const dy = Math.abs(corner.bottom - (bounds.top - offset))

  if (dx > 2 || dy > 2) {
    throw new Error(
      `${label}: pill corner ${JSON.stringify(corner)} is ${dx.toFixed(2)}, ${dy.toFixed(2)} px from bounds ${JSON.stringify(bounds)}`,
    )
  }
}

async function boxRect(driver, selector) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom }
  })()`)
}

async function maskBoundsScreen(driver) {
  const decoded = await maskPixels(driver)
  const { data, info } = decoded
  let minX = info.width
  let minY = info.height
  let maxX = -1
  let maxY = -1

  for (let index = 0; index < info.width * info.height; index += 1) {
    if (data[index * 4 + 3] === 0) {
      continue
    }

    const x = index % info.width
    const y = Math.floor(index / info.width)
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  if (maxX < 0) {
    throw new Error('The mask canvas is empty')
  }

  const canvas = await boxRect(driver, MAIN_CANVAS)

  if (canvas === null) {
    throw new Error('No mask canvas box')
  }

  return {
    left: canvas.left + (minX / info.width) * canvas.width,
    top: canvas.top + (minY / info.height) * canvas.height,
    right: canvas.left + ((maxX + 1) / info.width) * canvas.width,
    bottom: canvas.top + ((maxY + 1) / info.height) * canvas.height,
  }
}

async function rectPillCase(context) {
  const { driver, server } = context
  let record = null

  try {
    record = await openEditor(context)
    await createRectArea(driver)

    const check = async (label) => {
      assertPillAt(
        label,
        await pillCorner(driver, `${AREA} [data-mask-area-number]`),
        await boxRect(driver, AREA),
        await zoomScale(driver),
      )
    }

    await check('rect initial')

    const moveBox = await boxRect(driver, MOVE)
    await dragOnCanvas(
      driver,
      { x: moveBox.left + moveBox.width / 2, y: moveBox.top + moveBox.height / 2 },
      { x: moveBox.left + moveBox.width / 2 + 24, y: moveBox.top + moveBox.height / 2 + 18 },
      8,
    )
    await sleep(120)
    await check('rect moved')

    const handle = await boxRect(driver, `${AREA} [data-handle="se"]`)
    await dragOnCanvas(
      driver,
      { x: handle.left + handle.width / 2, y: handle.top + handle.height / 2 },
      { x: handle.left + handle.width / 2 + 28, y: handle.top + handle.height / 2 + 20 },
      8,
    )
    await sleep(120)
    await check('rect resized')

    await zoomTo(driver, '[aria-label="Zoom in"]')
    await check('rect zoomed')
    await zoomTo(driver, '[aria-label="Fit to screen"]')

    await driver.click('[aria-label="Remove reference from layer 1"]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-layer-ref]')`,
      WAIT_MS,
      'the unlinked rect reference',
    )
    await check('rect without reference')

    console.log('mask-editor: rect pill follows its mask bounds')
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

async function brushPillCase(context) {
  const { driver, server } = context
  let record = null

  try {
    record = await openEditor(context)
    await paintBand(driver)
    await driver.waitFor(`window.__e2e.exists('[data-mask-area-brush]')`, WAIT_MS, 'the brush pill')

    const check = async (label) => {
      assertPillAt(
        label,
        await pillCorner(driver, '[data-mask-area-brush] [data-mask-area-number]'),
        await maskBoundsScreen(driver),
        await zoomScale(driver),
      )
    }

    await check('brush painted')
    await eraseBand(driver, 0.17)
    await check('brush erased')

    const badge = await boxRect(driver, '[data-mask-area-brush] [data-mask-area-number]')
    await dragOnCanvas(
      driver,
      { x: badge.left + badge.width / 2, y: badge.top + badge.height / 2 },
      { x: badge.left + badge.width / 2 + 26, y: badge.top + badge.height / 2 + 14 },
      8,
    )
    await sleep(150)
    await check('brush moved')

    await zoomTo(driver, '[aria-label="Zoom in"]')
    await check('brush zoomed')

    console.log('mask-editor: brush pill follows its mask bounds')
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

async function areaTextPopoverCase(context) {
  const { driver, server } = context
  let record = null

  try {
    record = await openEditor(context)
    await createRectArea(driver)
    await openTextPopover(driver)

    const longText = Array.from({ length: 16 }, (_, index) => {
      return `line ${String(index + 1)} of area text`
    }).join('\n')

    await setAreaText(driver, longText)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(TEXT_FIELD)})?.value.length === ${String(longText.length)}`,
      WAIT_MS,
      'the long area text',
    )
    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-area-text-popover',
    })

    const beforeScale = await zoomScale(driver)
    const field = await boxRect(driver, TEXT_FIELD)

    if (field === null) {
      throw new Error('The area text field is missing')
    }

    await driver.evaluate(`document.querySelector(${JSON.stringify(TEXT_FIELD)}).scrollTop = 0`)
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: field.left + field.width / 2,
      y: field.top + field.height / 2,
      deltaX: 0,
      deltaY: 200,
    })
    await sleep(200)

    const afterScale = await zoomScale(driver)

    if (afterScale !== beforeScale) {
      throw new Error(
        `The area text wheel zoomed from ${String(beforeScale)} to ${String(afterScale)}`,
      )
    }

    const scrollTop = await driver.evaluate(
      `document.querySelector(${JSON.stringify(TEXT_FIELD)})?.scrollTop ?? 0`,
    )

    if (scrollTop <= 0) {
      throw new Error('The area text field did not scroll')
    }

    await driver.focus(TEXT_FIELD)
    await driver.pressKey(' ', 'Space')
    const isPan = await driver.evaluate(
      `(document.querySelector('[data-mask-stage] > div')?.className ?? '').includes('cursor-grab')`,
    )

    if (isPan) {
      throw new Error('Space typed in the area text field started pan mode')
    }

    await driver.pressKey('e', 'KeyE')
    const isErase = await driver.evaluate(
      `window.__e2e.all('button').some((node) => {
        return node.getAttribute('aria-label') === 'Erase' && node.getAttribute('aria-pressed') === 'true'
      })`,
    )

    if (isErase) {
      throw new Error('A brush key typed in the area text field switched tools')
    }

    const canvasPoint = await canvasPointOutsideField(driver)

    if (canvasPoint === null) {
      throw new Error('No canvas point outside the area text field')
    }

    const beforeTransform = await stageTransform(driver)

    await wheelAt(driver, canvasPoint, { deltaY: -100 })
    await wheelAt(driver, { x: canvasPoint.x, y: canvasPoint.y }, { deltaY: -100, modifiers: 2 })
    await wheelAt(driver, canvasPoint, { deltaX: 120 })

    if ((await zoomScale(driver)) !== beforeScale) {
      throw new Error('A wheel or pinch over the canvas changed zoom while the text field was open')
    }

    if ((await stageTransform(driver)) !== beforeTransform) {
      throw new Error('A wheel over the canvas panned the stage while the text field was open')
    }

    await driver.pressKey('Escape', 'Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(TEXT_FIELD)})`,
      WAIT_MS,
      'the area text field to close',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      15_000,
      'the mask editor to stay open after the text field closes',
    )

    await wheelAt(driver, canvasPoint, { deltaY: -100 })

    if ((await zoomScale(driver)) === beforeScale) {
      throw new Error('The wheel did not zoom after the area text field closed')
    }

    console.log('mask-editor: area text popover locks wheel, pinch, pan and keys')
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

async function waitEditorGone(driver, message) {
  await driver.waitFor(`!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`, WAIT_MS, message)
}

async function escapeCancelCase(context) {
  const { driver, server } = context
  let record = null

  try {
    record = await openEditor(context)

    await driver.pressKey('Escape', 'Escape')
    await waitEditorGone(driver, 'the mask editor to cancel right after open')

    await reopenEditor(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-editor] [data-mask-bar][data-mask-ready="true"]')`,
      WAIT_MS,
      'the ready mask editor',
    )
    await driver.clickText('Hand')
    await driver.mouseClick('[data-mask-canvas] canvas[aria-label="Mask canvas input"]')
    await driver.pressKey('Escape', 'Escape')
    await waitEditorGone(driver, 'the mask editor to cancel from the canvas')

    await reopenEditor(driver)
    await createRectArea(driver)
    await applyEditor(driver)
    await reopenEditor(driver)
    await openTextPopover(driver)
    await driver.pressKey('Escape', 'Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(TEXT_FIELD)})`,
      WAIT_MS,
      'the area text popover to close on Escape',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      10_000,
      'the mask editor to stay open after the popover close',
    )
    await driver.pressKey('Escape', 'Escape')
    await waitEditorGone(driver, 'the mask editor to cancel after the text field Escape')

    await reopenEditor(driver)
    await createRectArea(driver)
    await applyEditor(driver)
    await reopenEditor(driver)
    const opened = await driver.evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(MOVE)})
      if (node === null) return false
      node.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
      return true
    })()`)

    if (!opened) {
      throw new Error('The area move control is missing')
    }

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-area-popover]')`,
      WAIT_MS,
      'the area options popover',
    )
    await driver.evaluate(
      `document.querySelector('[data-mask-area-popover] button')?.focus() ?? null`,
    )
    await driver.pressKey('Escape', 'Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-area-popover]')`,
      WAIT_MS,
      'the area options popover to close on Escape',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      10_000,
      'the mask editor to stay open after the options popover close',
    )
    await driver.pressKey('Escape', 'Escape')
    await waitEditorGone(driver, 'the mask editor to cancel after the options Escape')

    console.log('mask-editor: Escape cancels from open, canvas, text field and popover')
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/mask/**', 'src/features/image-generator/mask-*.ts']

export const cases = [
  {
    name: 'mask/editor-areas',
    run: editorAreasCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask/area-pill-rect',
    run: rectPillCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask/area-pill-brush',
    run: brushPillCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask/area-text-popover',
    run: areaTextPopoverCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask/escape-cancel',
    run: escapeCancelCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
]
