import path from 'node:path'

import {
  clickGenerate,
  clickWhenReady,
  confirmDialog,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  paintMaskStroke,
  selectLocalImageModel,
  selectMaskToolsImageModel,
  waitForMaskedRun,
} from '../lib/mask.mjs'
import { readImagePage, seedImage, waitRecord } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function historyCardCount(driver) {
  return driver.evaluate(`document.querySelectorAll('[data-landmark="history-tile"]').length`)
}

export async function deleteRecord(server, id) {
  const response = await fetch(`${server.baseUrl}/api/images/${id}`, {
    method: 'DELETE',
    headers: { cookie: `upai_session=${server.token}` },
  })

  if (!response.ok) {
    throw new Error(`DELETE /api/images/${id}: ${String(response.status)}`)
  }
}

/**
 * Closes the media picker when the confirm left it open.
 */
async function closePickerIfOpen(driver) {
  const isOpen = await driver.evaluate(`window.__e2e.exists('[aria-label="Close picker"]')`)

  if (isOpen) {
    await driver.clickLabel('Close picker')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Close picker"]')`,
    15_000,
    'the media picker to close',
  )
}

async function paintStroke(driver) {
  await driver.clickText('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null || rect.width < 50 || rect.height < 50) {
    throw new Error(`The mask canvas rect is ${JSON.stringify(rect)}`)
  }

  // A blank mask already hashes to a non-empty signature, so the wait needs the value from before the stroke.
  const before = await driver.evaluate(
    `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`,
  )

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.2

  await driver.send('Page.bringToFront')
  await driver.evaluate(`performance.clearMeasures('mask-paint')`)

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
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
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

  await driver.waitFor(
    `(() => {
      const value = document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''
      return value !== 'empty' && value !== ${JSON.stringify(before)}
    })()`,
    WAIT_MS,
    'the committed mask stroke',
  )
}

function p95Of(samples) {
  const sorted = samples.slice().sort((left, right) => {
    return left - right
  })

  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]
}

async function logPaintP95(driver, width) {
  const samples = await driver.evaluate(
    `performance.getEntriesByName('mask-paint').map((entry) => entry.duration)`,
  )

  if (!Array.isArray(samples) || samples.length === 0) {
    console.log(`mask-mode ${String(width)}: no mask-paint samples`)

    return
  }

  const p95 = p95Of(samples)
  console.log(
    `mask-mode ${String(width)}: mask-paint p95 ${p95.toFixed(2)} ms, max ${Math.max(...samples).toFixed(2)} ms, ${String(samples.length)} samples`,
  )
}

async function maskModeCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e mask mode ${String(width)}`)
  const altRecord = await seedImage(server, `e2e mask mode alternate ${String(width)}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'paint the subject')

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

    const isActive = await driver.evaluate(`(() => {
      const button = document.querySelector('[aria-label="Mask"]')
      return button === null ? null : button.getAttribute('data-mask-active')
    })()`)

    if (isActive !== 'true') {
      throw new Error(`The mask button active state is ${JSON.stringify(isActive)}`)
    }

    const ratio = await driver.evaluate(`(() => {
      const card = document.querySelector('[data-mask-reference-card]')
      if (card === null) return 0
      const rect = card.getBoundingClientRect()
      return rect.height === 0 ? 0 : rect.width / rect.height
    })()`)

    if (ratio < 1.8) {
      throw new Error(`The mask card width ratio is ${String(ratio)}`)
    }

    const addState = await driver.evaluate(
      `document.querySelector('[data-add-reference]')?.getAttribute('aria-disabled') ?? null`,
    )
    const maskState = await driver.evaluate(
      `document.querySelector('[aria-label="Mask"]')?.getAttribute('aria-disabled') ?? null`,
    )

    if (addState !== null || maskState !== null) {
      throw new Error(`The mask mode button states are ${JSON.stringify({ addState, maskState })}`)
    }

    await driver.clickLabel('Add references')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[aria-label^="Use "]').length > 0`,
      20_000,
      'a generation tile for the reference replace confirm',
    )
    await clickWhenReady(driver, '[aria-label^="Use "]')
    await confirmDialog(driver, 'Replace the mask with a reference?', 'Cancel')
    await closePickerIfOpen(driver)

    await driver.clickLabel('Mask')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[aria-label^="Use "]').length > 1`,
      20_000,
      'a second generation tile for the mask replace confirm',
    )
    await driver.evaluate(`window.__e2e.all('[aria-label^="Use "]')[1].click()`)
    await confirmDialog(driver, 'Replace the current mask?', 'Cancel')
    await closePickerIfOpen(driver)

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor',
    )

    const actions = await driver.evaluate(
      `document.querySelector('[data-mask-actions]')?.innerText ?? ''`,
    )

    if (!actions.includes('Apply') || actions.includes('Generate') || actions.includes('Cut out')) {
      throw new Error(`The mask action bar is ${JSON.stringify(actions)}`)
    }

    const footerHeights = await driver.evaluate(
      `window.__e2e.all('[data-mask-actions] button').map((node) => Math.round(node.getBoundingClientRect().height))`,
    )

    if (footerHeights.length < 3 || footerHeights.some((height) => height !== 36)) {
      throw new Error(`The mask footer heights are ${JSON.stringify(footerHeights)}`)
    }

    if (process.env.E2E_MASK_SHOT === '1') {
      const empty = await driver.captureScreenshot(`mask-editor-empty-${String(width)}`)
      console.log(`# screenshot ${empty}`)
    }

    await paintStroke(driver)
    await logPaintP95(driver, width)
    await driver.clickLabel('Invert mask')

    if (process.env.E2E_MASK_SHOT === '1') {
      const file = await driver.captureScreenshot(`mask-editor-${String(width)}`)
      console.log(`# screenshot ${file}`)
    }

    await driver.waitFor(
      `(() => {
        const button = window.__e2e.all('[data-mask-actions] button').find((node) => node.innerText.trim() === 'Apply')
        return button !== undefined && !button.disabled
      })()`,
      WAIT_MS,
      'the Apply button to enable after a painted mask',
    )

    const applied = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-mask-actions] button').find((node) => node.innerText.trim() === 'Apply')
      if (button === undefined || button.disabled) return false
      button.click()
      return true
    })()`)

    if (!applied) {
      throw new Error('The Apply button is missing or disabled')
    }

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after Apply',
    )

    await driver.waitFor(
      `(() => {
        const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
        if (raw === null) return false
        const draft = JSON.parse(raw)
        const areas = draft.state?.maskDoc?.areas
        return Array.isArray(areas) && areas.length > 0
      })()`,
      WAIT_MS,
      'the applied mask set in the prompt box',
    )

    await driver.clickLabel('Remove mask')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-reference-card]')`,
      10_000,
      'the mask card to clear',
    )

    const isInactive = await driver.evaluate(`(() => {
      const button = document.querySelector('[aria-label="Mask"]')
      return button === null ? null : button.getAttribute('data-mask-active')
    })()`)

    if (isInactive !== null) {
      throw new Error(`The mask button still reads active as ${JSON.stringify(isInactive)}`)
    }
  } finally {
    await deleteRecord(server, record.id)
    await deleteRecord(server, altRecord.id)
  }
}

async function maskToolAccessCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask tools')

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectMaskToolsImageModel(driver)
    await setPrompt(driver, 'paint the subject')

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

    const order = await toolOrder(driver)

    if (order.join(',') !== 'Brush,Erase') {
      throw new Error(`The restricted mask toolbar order is ${JSON.stringify(order)}`)
    }

    const hasClear = await driver.evaluate(
      `document.querySelector('[data-mask-bar] [aria-label="Clear mask"]') !== null`,
    )

    if (!hasClear) {
      throw new Error('The clear mask button is missing')
    }

    if (
      await driver.evaluate(
        `document.querySelector('[data-mask-bar] [aria-label="Segment"]') !== null`,
      )
    ) {
      throw new Error('The segment tool is visible on a model that does not offer it')
    }

    await driver.pressKey('s')
    await driver.waitFor(
      `document.querySelector('[data-mask-bar] [aria-label="Brush"]')?.getAttribute('aria-pressed') === 'true'`,
      WAIT_MS,
      'the brush tool kept after the segment shortcut',
    )

    if (
      await driver.evaluate(
        `document.querySelector('[data-mask-bar] [aria-label="Segment"]') !== null`,
      )
    ) {
      throw new Error('The segment shortcut added the segment tool')
    }

    await closeMaskEditor(driver)
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function maskDragCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask drag')

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'drag a reference onto the mask')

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
    const emptyHeight = await driver.evaluate(
      `document.querySelector('[data-mask-refs-area]')?.getBoundingClientRect().height ?? 0`,
    )

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile]')`,
      15_000,
      'a draggable picker tile',
    )

    await realDragTo(
      driver,
      '[data-mask-picker] [data-picker-tile]',
      '[data-mask-image-box]',
      0.5,
      0.5,
    )
    await driver.waitFor(
      `(() => {
        const area = document.querySelector('[data-mask-refs-area]')
        return area !== null && area.querySelector('[data-mask-layer-ref]') !== null
      })()`,
      15_000,
      'the dropped reference in the layers list',
    )

    const filledHeight = await driver.evaluate(
      `document.querySelector('[data-mask-refs-area]')?.getBoundingClientRect().height ?? 0`,
    )

    if (Math.abs(emptyHeight - filledHeight) > 0.5) {
      throw new Error(
        `The refs row changed height from ${String(emptyHeight)} to ${String(filledHeight)}`,
      )
    }

    await closeMaskEditor(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] [data-mask-linked-quarter]').length === 0`,
      10_000,
      'no reference after cancel',
    )

    if (process.env.E2E_MASK_SHOT === '1') {
      const file = await driver.captureScreenshot('mask-editor-drag')
      console.log(`# screenshot ${file}`)
    }
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function clickLayer(driver, index) {
  await driver.waitFor(
    `(() => {
      const row = window.__e2e.all('[data-mask-layer-row]')[${String(index)}]
      if (row === undefined) return false
      row.click()
      return true
    })()`,
    WAIT_MS,
    `the layer row ${String(index)}`,
  )
}

async function selectLayer(driver, index) {
  await clickLayer(driver, index)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-layer-row]')[${String(index)}]?.getAttribute('data-selected') === 'true'`,
    15_000,
    'the selected mask layer',
  )
}

async function layerMaskKeptCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask layer keeps its stroke')

  try {
    await openMaskOnGeneration(context, 'keep the stroke on the layer')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile to click',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1`,
      15_000,
      'the first layer',
    )

    await realDragTo(
      driver,
      '[data-mask-picker] [data-picker-tile]',
      '[data-mask-image-box]',
      0.65,
      0.65,
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2`,
      15_000,
      'the second layer',
    )

    await selectLayer(driver, 0)
    await paintStroke(driver)

    const signature = await driver.evaluate(
      `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`,
    )

    if (signature === '' || signature === 'empty') {
      throw new Error(`The first layer has no stroke: ${JSON.stringify(signature)}`)
    }

    await selectLayer(driver, 1)

    const secondId = await driver.evaluate(
      `window.__e2e.all('[data-mask-layer-row]')[1]?.dataset.areaId ?? ''`,
    )

    if (secondId === '') {
      throw new Error('The second layer has no area box')
    }

    const secondBox = await driver.evaluate(`(() => {
      const box = document.querySelector('[data-mask-area-rect][data-area-id="${secondId}"]')
      if (box === null) return null
      const rect = box.getBoundingClientRect()
      return { left: rect.left, top: rect.top }
    })()`)

    if (secondBox === null) {
      throw new Error('The second layer has no area box to move')
    }

    await realDragTo(
      driver,
      `[data-mask-area-rect][data-area-id="${secondId}"] [data-mask-area-number]`,
      '[data-mask-image-box]',
      0.35,
      0.3,
    )

    await driver.waitFor(
      `(() => {
        const box = document.querySelector('[data-mask-area-rect][data-area-id="${secondId}"]')
        if (box === null) return false
        const rect = box.getBoundingClientRect()
        return Math.abs(rect.left - ${secondBox.left}) > 4 || Math.abs(rect.top - ${secondBox.top}) > 4
      })()`,
      15_000,
      'the second ref box to move',
    )

    await selectLayer(driver, 0)
    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') === ${JSON.stringify(signature)}`,
      15_000,
      'the first layer stroke after moving the second ref box',
    )

    if (process.env.E2E_MASK_SHOT === '1') {
      const file = await driver.captureScreenshot('mask-layer-keeps-stroke')
      console.log(`# screenshot ${file}`)
    }

    await closeMaskEditor(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] [data-mask-linked-quarter]').length === 0`,
      10_000,
      'no reference after cancel',
    )

    console.log(`mask layers ${String(context.width)}: the first layer kept its stroke`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function stableMaskSignature(driver) {
  const deadline = Date.now() + WAIT_MS
  let previous = ''
  let stable = 0

  while (Date.now() < deadline) {
    const current = await driver.evaluate(
      `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`,
    )

    if (current !== '' && current !== 'empty' && current === previous) {
      stable += 1

      if (stable >= 3) {
        return current
      }
    } else {
      stable = 0
    }

    previous = current
    await sleep(150)
  }

  throw new Error(`The mask signature never settled: ${JSON.stringify(previous)}`)
}

async function areaRect(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector('[data-mask-area-rect]')
    if (node === null) return null
    const left = parseFloat(node.style.left)
    const top = parseFloat(node.style.top)
    const width = parseFloat(node.style.width)
    const height = parseFloat(node.style.height)
    return { left, top, width, height, centerX: left + width / 2, centerY: top + height / 2 }
  })()`)
}

export async function realDragTo(driver, sourceSelector, targetSelector, fx, fy, options = {}) {
  const sourceIndex = options.sourceIndex ?? 0
  const points = await driver.evaluate(`(() => {
    const source = document.querySelectorAll(${JSON.stringify(sourceSelector)})[${String(sourceIndex)}]
    const target = document.querySelector(${JSON.stringify(targetSelector)})
    if (source === null || target === null) return null
    const from = source.getBoundingClientRect()
    const to = target.getBoundingClientRect()
    return {
      fromX: from.left + from.width / 2,
      fromY: from.top + from.height / 2,
      toX: to.left + to.width * ${String(fx)},
      toY: to.top + to.height * ${String(fy)},
    }
  })()`)

  if (points === null) {
    throw new Error(`The drag source ${sourceSelector} or target ${targetSelector} is missing`)
  }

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

  if (options.expectGhost === true) {
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-drop-ghost]')`,
      5_000,
      'the drop ghost during a real drag',
    )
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

function hasSharedRef(entry) {
  const counts = new Map()

  for (const region of entry.input?.maskMode?.regions ?? []) {
    for (const refId of region.refIds ?? []) {
      counts.set(refId, (counts.get(refId) ?? 0) + 1)
    }
  }

  return [...counts.values()].some((count) => {
    return count >= 2
  })
}

async function waitForSharedRefRegions(server) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api('/api/images?limit=20')
    const record = (page.items ?? []).find((entry) => {
      return entry.status === 'completed' && hasSharedRef(entry)
    })

    if (record !== undefined) {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error('No masked run with one ref on two regions')
}

async function refAreasCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask layer areas')

  try {
    await openMaskOnGeneration(context, 'place references on the mask')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile to click',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'a centered layer for the clicked reference',
    )

    const clicked = await areaRect(driver)
    const numbers = await driver.evaluate(`(() => {
      return {
        layers: Array.from(document.querySelectorAll('[data-mask-layer-number]')).map((node) => {
          return node.innerText.trim()
        }),
        area: document.querySelector('[data-mask-area-rect] [data-mask-area-number]')?.innerText ?? '',
      }
    })()`)

    if (clicked === null || Math.abs(clicked.centerX - 50) > 2) {
      throw new Error(`The clicked ref area is ${JSON.stringify(clicked)}`)
    }

    if (numbers.layers[numbers.layers.length - 1] !== `Layer ${numbers.area.trim()}`) {
      throw new Error(`The layer numbers are ${JSON.stringify(numbers)}`)
    }

    await realDragTo(
      driver,
      '[data-mask-area-rect] [data-mask-area-number]',
      '[data-mask-image-box]',
      0.2,
      0.2,
    )
    await driver.waitFor(
      `(() => {
        const badge = document.querySelector('[data-mask-area-rect] [data-mask-area-number]')
        const box = document.querySelector('[data-mask-image-box]')
        if (badge === null || box === null) return false
        const badgeRect = badge.getBoundingClientRect()
        const boxRect = box.getBoundingClientRect()
        const centerX = (badgeRect.left + badgeRect.width / 2 - boxRect.left) / boxRect.width
        return centerX < 0.3
      })()`,
      15_000,
      'the moved area',
    )

    const badge = await driver.evaluate(`(() => {
      const node = document.querySelector('[data-mask-area-rect] [data-mask-area-number]')
      const box = document.querySelector('[data-mask-image-box]')
      if (node === null || box === null) return null
      const badgeRect = node.getBoundingClientRect()
      const boxRect = box.getBoundingClientRect()
      return {
        centerX: ((badgeRect.left + badgeRect.width / 2 - boxRect.left) / boxRect.width) * 100,
        centerY: ((badgeRect.top + badgeRect.height / 2 - boxRect.top) / boxRect.height) * 100,
      }
    })()`)

    if (
      badge === null ||
      Math.abs(badge.centerX - 0.2 * 100) > 3 ||
      Math.abs(badge.centerY - 0.2 * 100) > 3
    ) {
      throw new Error(`The badge drag moved the layer to ${JSON.stringify(badge)}`)
    }

    await realDragTo(
      driver,
      '[data-mask-picker] [data-picker-tile]',
      '[data-mask-image-box]',
      0.6,
      0.6,
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2 && window.__e2e.all('[data-mask-layer-ref]').length === 2`,
      15_000,
      'a second layer on the same reference',
    )

    await driver.captureScreenshot('mask-layers')

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    await clickGenerate(driver)
    await waitForSharedRefRegions(server)

    console.log(`mask layers ${String(context.width)}: two regions share one ref`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function dragLayerBadgeOutAndBack(driver) {
  const points = await driver.evaluate(`(() => {
    const badge = document.querySelector('[data-mask-area-rect] [data-mask-area-number]')
    const box = document.querySelector('[data-mask-image-box]')
    if (badge === null || box === null) return null
    const badgeRect = badge.getBoundingClientRect()
    const boxRect = box.getBoundingClientRect()
    // Whole pixels so the down event and the final move report the same client point.
    return {
      fromX: Math.round(badgeRect.left + badgeRect.width / 2),
      fromY: Math.round(badgeRect.top + badgeRect.height / 2),
      outX: Math.round(boxRect.left - 48),
      outY: Math.round(badgeRect.top + badgeRect.height / 2),
    }
  })()`)

  if (points === null) {
    throw new Error('No layer badge to drag')
  }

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
  // The press selects the layer and loads its committed mask, which can differ from the live paint.
  await sleep(100)
  const pressed = await stableMaskSignature(driver)
  // The layer move applies on a frame. Give each move a frame before the release.
  await sleep(32)

  const path = [
    [points.outX, points.outY],
    [points.fromX, points.fromY],
  ]

  for (const [targetX, targetY] of path) {
    for (let step = 1; step <= 8; step += 1) {
      const x = Math.round(points.fromX + ((targetX - points.fromX) * step) / 8)
      const y = Math.round(points.fromY + ((targetY - points.fromY) * step) / 8)

      await driver.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
        button: 'left',
        buttons: 1,
      })
      await sleep(16)
    }
  }

  await sleep(32)
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: points.fromX,
    y: points.fromY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  return pressed
}

async function assertMaskHintBelowLayers(driver) {
  const isBelow = await driver.evaluate(`(() => {
    const hint = document.querySelector('[data-mask-hint]')
    const layers = document.querySelector('[data-mask-layers]')
    if (hint === null || layers === null) return false
    return hint.getBoundingClientRect().top >= layers.getBoundingClientRect().bottom - 1
  })()`)

  if (!isBelow) {
    throw new Error('The "Need at least one mask" hint is not below the layers')
  }
}

async function maskLayerMoveCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask layer moves by its badge')

  try {
    await openMaskOnGeneration(context, 'move a mask layer by its number')
    await assertMaskHintBelowLayers(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile to click',
    )
    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1`,
      15_000,
      'the mask layer',
    )
    // Select the layer so the paint lands in it before the badge drag starts.
    await driver.mouseClick('[data-mask-layers] [data-mask-layer-row]')

    await paintStroke(driver)
    const signature = await dragLayerBadgeOutAndBack(driver)

    if (signature === '' || signature === 'empty') {
      throw new Error(`The layer has no stroke: ${JSON.stringify(signature)}`)
    }

    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') === ${JSON.stringify(signature)}`,
      15_000,
      'the mask after dragging the layer out and back',
    )

    console.log(`mask layers ${String(context.width)}: dragging the badge kept the mask`)

    // Only the number circle starts a layer move. A body drag leaves the rect in place.
    const beforeBodyDrag = await areaRect(driver)

    await realDragTo(driver, '[data-mask-area-rect]', '[data-mask-image-box]', 0.85, 0.85)
    await new Promise((resolve) => {
      setTimeout(resolve, 300)
    })

    const afterBodyDrag = await areaRect(driver)

    if (
      beforeBodyDrag === null ||
      afterBodyDrag === null ||
      Math.abs(afterBodyDrag.centerX - beforeBodyDrag.centerX) > 0.5 ||
      Math.abs(afterBodyDrag.centerY - beforeBodyDrag.centerY) > 0.5
    ) {
      throw new Error(
        `A body drag moved the layer from ${JSON.stringify(beforeBodyDrag)} to ${JSON.stringify(afterBodyDrag)}`,
      )
    }

    await closeMaskEditor(driver)
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function openMaskOnGenerationWith(params) {
  const { context, prompt, isLocalModel } = params
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')

  if (isLocalModel) {
    await selectLocalImageModel(driver)
  }

  await setPrompt(driver, prompt)

  await openMaskPicker(driver)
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
    `window.__e2e.exists('[data-mask-editor] [data-mask-bar][data-mask-ready="true"]')`,
    WAIT_MS,
    'the ready mask editor',
  )
}

export async function openMaskOnGeneration(context, prompt) {
  return openMaskOnGenerationWith({ context, prompt, isLocalModel: true })
}

export async function openGuideMaskOnGeneration(context, prompt) {
  return openMaskOnGenerationWith({ context, prompt, isLocalModel: false })
}

export async function closeMaskEditor(driver) {
  await driver.clickText('Cancel')
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing') || !window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the discard dialog or a closed editor',
  )

  const isDiscardAsked = await driver.evaluate(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing')`,
  )

  if (isDiscardAsked) {
    await driver.clickText('Discard')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the closed mask editor',
  )
}

async function openCleanUpFromHistory(context) {
  const { driver } = context

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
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

  await driver.waitFor(
    `window.__e2e.exists('[data-clean-up-editor]')`,
    WAIT_MS,
    'the clean up editor',
  )
}

async function toolOrder(driver) {
  return driver.evaluate(`(() => {
    const group = document.querySelector('[data-mask-bar] [data-mask-group]')
    if (group === null) return []
    return Array.from(group.querySelectorAll('button[aria-label]'))
      .filter((node) => {
        return !(node.getAttribute('aria-label') ?? '').startsWith('Segment tier')
      })
      .map((node) => {
        return node.getAttribute('aria-label')
      })
  })()`)
}

async function maskControlHeights(driver) {
  return driver.evaluate(`(() => {
    const heights = (nodes) => Array.from(nodes).map((node) => node.getBoundingClientRect().height)
    return {
      groups: heights(document.querySelectorAll('[data-mask-bar] [data-mask-group]')),
      buttons: heights(document.querySelectorAll('[data-mask-bar] [data-mask-group] button')),
    }
  })()`)
}

async function expectMaskToolbarHeights(driver) {
  const heights = await maskControlHeights(driver)
  const badButton = heights.buttons.find((height) => Math.abs(height - 36) > 0.5)
  const badGroup = heights.groups.find((height) => Math.abs(height - 40) > 0.5)

  if (badButton !== undefined) {
    throw new Error(`A mask toolbar control is ${String(badButton)} px high`)
  }

  if (badGroup !== undefined) {
    throw new Error(`A mask toolbar group is ${String(badGroup)} px high`)
  }
}

async function toolButtonRects(driver) {
  return driver.evaluate(`(() => {
    const group = document.querySelector('[data-mask-bar] [data-mask-group]')
    if (group === null) return []
    return Array.from(group.querySelectorAll('button[aria-label]'))
      .filter((node) => {
        return !(node.getAttribute('aria-label') ?? '').startsWith('Segment tier')
      })
      .map((node) => {
        const rect = node.getBoundingClientRect()
        return {
          label: node.getAttribute('aria-label'),
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        }
      })
  })()`)
}

async function maskBarWidths(driver) {
  return driver.evaluate(`(() => {
    return Array.from(document.querySelectorAll('[data-mask-bar] [data-mask-group]')).map((node) => {
      return Math.round(node.getBoundingClientRect().width)
    })
  })()`)
}

async function maskSegmentControl(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector('[data-mask-segment]')
    if (node === null) return null
    const trigger = node.querySelector('[aria-label^="Segment tier"]')
    return {
      inBar: node.closest('[data-mask-bar]') !== null,
      height: Math.round(node.getBoundingClientRect().height),
      triggerHeight: trigger === null ? 0 : Math.round(trigger.getBoundingClientRect().height),
      hasTrigger: trigger !== null,
      hasModelLabel: (node.textContent ?? '').includes('Model'),
    }
  })()`)
}

async function maskSessionCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask session')

  try {
    await openMaskOnGeneration(context, 'keep the subject')

    const maskOrder = await toolOrder(driver)

    if (maskOrder.join(',') !== 'Segment,Brush,Circle,Rectangle,Erase,Hand') {
      throw new Error(`The mask toolbar order is ${JSON.stringify(maskOrder)}`)
    }

    await expectMaskToolbarHeights(driver)

    const rectsBefore = await toolButtonRects(driver)
    const widthsBefore = await maskBarWidths(driver)
    const segment = await maskSegmentControl(driver)

    if (segment === null || !segment.inBar || !segment.hasTrigger || segment.hasModelLabel) {
      throw new Error(`The segment control is ${JSON.stringify(segment)}`)
    }

    if (Math.abs(segment.height - (rectsBefore[0]?.height ?? 0)) > 0.5) {
      throw new Error(`The segment control height is ${String(segment.height)}`)
    }

    const offSquare = rectsBefore.find((rect) => {
      return Math.abs(rect.width - rect.height) > 0.5 || Math.abs(rect.width - 36) > 0.5
    })

    if (offSquare !== undefined) {
      throw new Error(`A tool button is not square: ${JSON.stringify(offSquare)}`)
    }

    for (const label of ['Segment', 'Circle', 'Rectangle', 'Erase', 'Hand', 'Brush']) {
      await driver.clickLabel(label)
      await driver.waitFor(
        `document.querySelector('[data-mask-bar] [aria-label="${label}"]')?.getAttribute('aria-pressed') === 'true'`,
        WAIT_MS,
        `the ${label} tool selected`,
      )

      const rects = await toolButtonRects(driver)
      const widths = await maskBarWidths(driver)

      if (JSON.stringify(rects) !== JSON.stringify(rectsBefore)) {
        throw new Error(`The tool buttons moved when ${label} was selected`)
      }

      if (JSON.stringify(widths) !== JSON.stringify(widthsBefore)) {
        throw new Error(`The toolbar resized when ${label} was selected: ${JSON.stringify(widths)}`)
      }
    }

    await driver.clickLabel('Segment')
    await driver.waitFor(
      `document.querySelector('[data-mask-bar] [aria-label="Segment"]')?.getAttribute('aria-pressed') === 'true'`,
      WAIT_MS,
      'the segment tool selected',
    )

    if (process.env.E2E_MASK_SHOT === '1') {
      const file = await driver.captureScreenshot('mask-engine-row')
      console.log(`# screenshot ${file}`)

      await driver.evaluate(`(() => {
        const button = [...document.querySelectorAll('[data-mask-bar] button')].find((node) => {
          return (node.getAttribute('aria-label') ?? '').startsWith('Segment tier')
        })
        if (button === undefined) return false
        button.click()
        return true
      })()`)
      await driver.waitFor(
        `window.__e2e.exists('[role="radiogroup"][aria-label="Segment tier"]')`,
        WAIT_MS,
        'the segment tier menu',
      )
      const tier = await driver.captureScreenshot('mask-segment-tier')
      console.log(`# screenshot ${tier}`)
    }

    await closeMaskEditor(driver)
    await openCleanUpFromHistory(context)

    const cleanOrder = await toolOrder(driver)

    if (cleanOrder.join(',') !== 'Brush,Circle,Rectangle,Erase,Hand') {
      throw new Error(`The clean up toolbar order is ${JSON.stringify(cleanOrder)}`)
    }

    await expectMaskToolbarHeights(driver)

    const state = await driver.evaluate(`(() => {
      const bar = document.querySelector('[data-mask-bar]')
      const brush = bar?.querySelector('[aria-label="Brush"]')
      return {
        hasSegment: bar !== null && bar.querySelector('[aria-label="Segment"]') !== null,
        isBrush: brush?.getAttribute('aria-pressed') ?? null,
        hasMagic: window.__e2e.exists('[data-mask-magic]'),
        hasOutline: window.__e2e.exists('[data-mask-magic-path]'),
      }
    })()`)

    if (state.hasSegment !== false) {
      throw new Error('Clean up still shows the Segment tool')
    }

    if (state.isBrush !== 'true') {
      throw new Error(`Clean up tool state is ${JSON.stringify(state.isBrush)}`)
    }

    if (state.hasMagic || state.hasOutline) {
      throw new Error(`Clean up kept segment state ${JSON.stringify(state)}`)
    }
  } finally {
    await deleteRecord(server, record.id)
  }
}

export async function areaBoxes(driver) {
  return driver.evaluate(`(() => {
    const box = document.querySelector('[data-mask-image-box]')
    if (box === null) return null
    const boxRect = box.getBoundingClientRect()
    return Array.from(document.querySelectorAll('[data-mask-area-rect]')).map((node) => {
      const rect = node.getBoundingClientRect()
      return {
        left: rect.left - boxRect.left,
        top: rect.top - boxRect.top,
        width: rect.width,
        height: rect.height,
      }
    })
  })()`)
}

function boxesMatch(before, after, tolerance) {
  if (before === null || after === null || before.length !== after.length) {
    return false
  }

  return before.every((entry, index) => {
    const other = after[index]
    return (
      other !== undefined &&
      Math.abs(entry.left - other.left) <= tolerance &&
      Math.abs(entry.top - other.top) <= tolerance &&
      Math.abs(entry.width - other.width) <= tolerance &&
      Math.abs(entry.height - other.height) <= tolerance
    )
  })
}

async function openMaskFromCard(driver) {
  // Apply closes the editor before the prompt bar stores the mask files, so the
  // card can show its linked refs from the placeholders alone. Wait for the
  // stored mask document to carry both files and for the ref images to load.
  await driver.waitFor(
    `(() => {
      const raw = localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
      if (raw === null) return false
      const areas = JSON.parse(raw).state?.maskDoc?.areas ?? []
      const applied = areas.filter((area) => Boolean(area.maskFile))
      if (applied.length !== 2) return false
      const primary = document.querySelector('[data-mask-reference-card] img')
      if (primary === null || !primary.complete || primary.naturalWidth === 0) return false
      const quarters = window.__e2e.all('[data-mask-linked-quarter] img')
      return quarters.length === 2 && quarters.every((img) => img.complete && img.naturalWidth > 0)
    })()`,
    15_000,
    'the applied mask document and its ref images',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 2 && window.__e2e.all('[data-mask-layer-ref]').length === 2`,
    WAIT_MS,
    'both restored layer references',
  )
}

async function maskRefRestoreCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask ref restore')

  try {
    await openMaskOnGeneration(context, 'restore the layer references')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 2`,
      15_000,
      'two picker tiles for the two layer refs',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the first layer reference',
    )

    await realDragTo(
      driver,
      '[data-mask-picker] [data-picker-tile]',
      '[data-mask-image-box]',
      0.68,
      0.68,
      { sourceIndex: 1 },
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2 && window.__e2e.all('[data-mask-layer-ref]').length === 2`,
      15_000,
      'the second layer reference',
    )

    const before = await areaBoxes(driver)

    await driver.setViewport(context.width, context.height, 2)
    await driver.captureScreenshot(`mask-ref-restore-${String(context.width)}`)
    await driver.setViewport(context.width, context.height, 1)

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    await openMaskFromCard(driver)

    const afterReopen = await areaBoxes(driver)

    if (!boxesMatch(before, afterReopen, 1)) {
      throw new Error(
        `Reopen moved the ref boxes: ${JSON.stringify(before)} -> ${JSON.stringify(afterReopen)}`,
      )
    }

    await closeMaskEditor(driver)

    await driver.reload()
    await gotoTab(driver, 'Image')

    await openMaskFromCard(driver)

    const afterReload = await areaBoxes(driver)

    if (!boxesMatch(before, afterReload, 1)) {
      throw new Error(
        `Reload moved the ref boxes: ${JSON.stringify(before)} -> ${JSON.stringify(afterReload)}`,
      )
    }

    await closeMaskEditor(driver)

    console.log(`mask ref restore ${String(context.width)}: two refs kept on reopen and reload`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function clickMenuItem(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const items = window.__e2e.all('[role="menuitem"]').filter((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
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

  if (!clicked) {
    throw new Error(`No ${label} menu item`)
  }
}

async function maskUseFromToolCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e use mask from tool ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'paint the subject')

    await driver.mouseClick('[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row]')`,
      WAIT_MS,
      'the tool picker',
    )
    await driver.mouseClick('[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool bar',
    )

    await tileClick(driver, 'Open image details')
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await clickMenuItem(driver, 'Mask')
    await confirmDialog(driver, 'Switch to mask mode?', 'Switch')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after Use mask',
    )
    await driver.waitFor(
      `!window.__e2e.exists('[data-image-prompt-bar][data-tool-mode]') && window.__e2e.exists('[data-image-references][data-mask-mode="true"]')`,
      WAIT_MS,
      'the bar in mask mode',
    )

    const hasAreas = await driver.evaluate(
      `window.__e2e.exists('[data-mask-editor] [data-mask-bar]') && window.__e2e.exists('[data-mask-area-layer]')`,
    )

    if (!hasAreas) {
      throw new Error('The mask editor has no area controls')
    }

    await driver.captureScreenshot('p42-use-mask-from-tool')

    const known = new Set(
      ((await readImagePage(server)).items ?? []).map((item) => {
        return item.id
      }),
    )
    const cardsBefore = await historyCardCount(driver)

    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    const run = await waitForMaskedRun({
      server,
      sourceId: record.id,
      known,
      readPage: () => {
        return readImagePage(server)
      },
    })

    if (run.attachedTo?.recordId !== record.id) {
      throw new Error(`The mask run is not attached: ${JSON.stringify(run.attachedTo)}`)
    }

    if ((await historyCardCount(driver)) !== cardsBefore) {
      throw new Error('The mask run added a History card')
    }

    await waitRecord(
      server,
      '/api/images',
      run.id,
      (record) => {
        return record.status === 'completed'
      },
      'completed mask run',
    )

    console.log(`use mask from tool mode ${String(context.width)}: the run stayed on the source`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/generator/references/**',
  'src/features/image-generator/**',
]

export const maskModeCases = [
  {
    name: 'mask-mode/reference-card',
    run: maskModeCase,
  },
  {
    name: 'mask-mode/drag-to-refs',
    run: maskDragCase,
  },
  {
    name: 'mask-mode/ref-areas',
    run: refAreasCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask-mode/ref-restore',
    run: maskRefRestoreCase,
  },
  {
    name: 'mask-mode/layer-keeps-stroke',
    run: layerMaskKeptCase,
  },
  {
    name: 'mask-mode/layer-moves-by-badge',
    run: maskLayerMoveCase,
  },
  {
    name: 'mask-mode/session-state',
    run: maskSessionCase,
  },
  {
    name: 'mask-mode/tool-access',
    run: maskToolAccessCase,
  },
  {
    name: 'mask-mode/use-mask-from-tool',
    run: maskUseFromToolCase,
  },
]
