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
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const STAGE = '[data-mask-stage]'
const AREA = '[data-mask-area-rect]'
const MOVE = `${AREA} [data-mask-area-number]`
const TEXT_BUTTON = `${AREA} [aria-label="Edit text for area 1"]`
const TEXT_FIELD = '[aria-label="Text for area 1"]'
const MAIN_CANVAS = '[data-mask-canvas] canvas'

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

async function canvasRect(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(STAGE)})`)

  if (rect === null || rect.width < 200 || rect.height < 200) {
    throw new Error(`The mask stage rect is ${JSON.stringify(rect)}`)
  }

  return rect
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

async function paintBrush(driver) {
  const stage = await canvasRect(driver)

  await driver.clickText('Brush')
  await dragOnCanvas(
    driver,
    { x: stage.x + stage.width * 0.4, y: stage.y + stage.height * 0.7 },
    { x: stage.x + stage.width * 0.55, y: stage.y + stage.height * 0.7 },
  )
}

async function eraseStroke(driver) {
  const stage = await canvasRect(driver)

  await driver.clickText('Erase')
  await dragOnCanvas(
    driver,
    { x: stage.x + stage.width * 0.42, y: stage.y + stage.height * 0.7 },
    { x: stage.x + stage.width * 0.48, y: stage.y + stage.height * 0.7 },
  )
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

async function openTextPopover(driver) {
  await driver.mouseClick(TEXT_BUTTON)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(TEXT_FIELD)})`,
    WAIT_MS,
    'the area text field',
  )
}

async function typePrompt(driver, text) {
  await openTextPopover(driver)
  await driver.typeInto(TEXT_FIELD, text)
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

async function p419Case(context) {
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
      return {
        moveLabel: move.getAttribute('aria-label'),
        textLabel: text.getAttribute('aria-label'),
        isGlass: surface !== null,
        moveCursor: getComputedStyle(move).cursor,
      }
    })()`)

    if (group === null) {
      throw new Error('The area control group is missing')
    }

    if (group.moveLabel !== 'Move area 1' || group.textLabel !== 'Edit text for area 1') {
      throw new Error(`The area control names are ${JSON.stringify(group)}`)
    }

    if (!group.isGlass || group.moveCursor !== 'move') {
      throw new Error(`The area control style is ${JSON.stringify(group)}`)
    }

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

    await paintBrush(driver)
    await eraseStroke(driver)

    const beforeApply = await canvasData(driver)
    const beforeSignature = await driver.evaluate(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature`,
    )

    if (beforeApply === '') {
      throw new Error('The mask canvas has no pixels')
    }

    await driver.captureScreenshot('mask-p41-9-before-apply')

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
    await driver.waitFor(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature === ${JSON.stringify(beforeSignature)}`,
      WAIT_MS,
      'the applied mask canvas',
    )
    await driver.evaluate(
      `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))`,
    )

    const afterApply = await canvasData(driver)

    if (afterApply !== beforeApply) {
      throw new Error('The preview and the applied mask differ')
    }

    await driver.captureScreenshot('mask-p41-9-after-apply')
    await driver.captureScreenshot('mask-p41-9-controls')

    const appliedCanvas = afterApply
    const appliedRect = await areaRect(driver)

    await typePrompt(driver, 'discard me')
    await eraseStroke(driver)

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

    const restoredCanvas = await canvasData(driver)
    const restoredRect = await areaRect(driver)

    if (restoredCanvas !== appliedCanvas) {
      throw new Error('Cancel did not restore the committed mask')
    }

    if (JSON.stringify(restoredRect) !== JSON.stringify(appliedRect)) {
      throw new Error('Cancel did not restore the area position')
    }

    await openTextPopover(driver)
    const prefilled = await driver.evaluate(
      `document.querySelector(${JSON.stringify(TEXT_FIELD)})?.value ?? ''`,
    )

    if (prefilled !== 'make it blue') {
      throw new Error(`The popover shows ${JSON.stringify(prefilled)}`)
    }

    await driver.pressKey('Escape', 'Escape')
    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after the second apply',
    )

    await clickGenerate(driver)
    await sleep(1500)

    const records = await server.api('/api/images')
    const sent = records.items.find((item) => {
      return String(item.input?.prompt ?? '').includes('make it blue')
    })

    if (sent === undefined) {
      throw new Error('No mock generation sent the area text')
    }

    console.log(`mask-p41-9: area controls at ${current}, preview ${sent.id}`)
  } finally {
    if (record !== null) {
      await deleteRecord(server, record.id)
    }
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/mask/**', 'src/features/image-generator/mask-*.ts']

export const cases = [
  {
    name: 'mask/p41-9-editor',
    run: p419Case,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
