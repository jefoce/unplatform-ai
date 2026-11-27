import {
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'

async function deleteRecord(server, id) {
  const response = await fetch(`${server.baseUrl}/api/images/${id}`, {
    method: 'DELETE',
    headers: { cookie: `upai_session=${server.token}` },
  })

  if (!response.ok) {
    throw new Error(`DELETE /api/images/${id}: ${String(response.status)}`)
  }
}

async function clickFirstGeneration(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Use ')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No generation tile in the picker')
  }
}

async function selectCustomModel(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('CU1') && node.innerText.includes('SDXL Image (local)'))`,
    WAIT_MS,
    'the custom image model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('CU1') && node.innerText.includes('SDXL Image (local)'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No custom image model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function paintStroke(driver) {
  await driver.clickText('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null || rect.width < 50 || rect.height < 50) {
    throw new Error(`The mask canvas rect is ${JSON.stringify(rect)}`)
  }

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
    `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') !== 'empty'`,
    WAIT_MS,
    'the painted mask buffer',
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

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectCustomModel(driver)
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

    if (addState !== 'true') {
      throw new Error(`The add reference button disabled state is ${JSON.stringify(addState)}`)
    }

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
  }
}

async function maskDragCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask drag')

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectCustomModel(driver)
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
      `window.__e2e.exists('[data-mask-picker] [data-media-drag]')`,
      15_000,
      'a draggable picker tile',
    )

    await realDragTo(
      driver,
      '[data-mask-picker] [data-media-drag]',
      '[data-mask-image-box]',
      0.5,
      0.5,
    )
    await driver.waitFor(
      `(() => {
        const area = document.querySelector('[data-mask-refs-area]')
        return area !== null && area.innerText.includes('Image 2')
      })()`,
      15_000,
      'the dropped reference in the references area',
    )

    const filledHeight = await driver.evaluate(
      `document.querySelector('[data-mask-refs-area]')?.getBoundingClientRect().height ?? 0`,
    )

    if (Math.abs(emptyHeight - filledHeight) > 0.5) {
      throw new Error(
        `The refs row changed height from ${String(emptyHeight)} to ${String(filledHeight)}`,
      )
    }

    await driver.clickText('Cancel')
    await driver.waitFor(
      `window.__e2e.all('[data-image-references] [data-mask-linked-quarter]').length === 1`,
      10_000,
      'one linked quarter in the prompt bar',
    )

    if (process.env.E2E_MASK_SHOT === '1') {
      const file = await driver.captureScreenshot('mask-editor-drag')
      console.log(`# screenshot ${file}`)
    }
  } finally {
    await deleteRecord(server, record.id)
  }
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

async function realDragTo(driver, sourceSelector, targetSelector, fx, fy, options = {}) {
  const points = await driver.evaluate(`(() => {
    const source = document.querySelector(${JSON.stringify(sourceSelector)})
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

  let dragData = null
  const off = driver.on('Input.dragIntercepted', (params) => {
    dragData = params.data
  })

  await driver.send('Input.setInterceptDrags', { enabled: true })

  try {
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
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: points.fromX + 20,
      y: points.fromY + 20,
      button: 'left',
      buttons: 1,
    })

    const deadline = Date.now() + 5_000

    while (dragData === null && Date.now() < deadline) {
      await new Promise((resolve) => {
        setTimeout(resolve, 25)
      })
    }

    if (dragData === null) {
      throw new Error('The media drag was not intercepted')
    }

    const data = {
      items: dragData.items.map((item) => {
        return { mimeType: item.mimeType, data: item.data }
      }),
      dragOperationsMask: 1,
    }

    await driver.send('Input.dispatchDragEvent', {
      type: 'dragEnter',
      x: points.toX,
      y: points.toY,
      data,
    })
    await driver.send('Input.dispatchDragEvent', {
      type: 'dragOver',
      x: points.toX,
      y: points.toY,
      data,
    })

    if (options.expectGhost === true) {
      await driver.waitFor(
        `window.__e2e.exists('[data-mask-drop-ghost]')`,
        5_000,
        'the drop ghost during a real drag',
      )
    }

    await driver.send('Input.dispatchDragEvent', {
      type: 'drop',
      x: points.toX,
      y: points.toY,
      data,
    })
  } finally {
    off()
    await driver.send('Input.setInterceptDrags', { enabled: false })
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: points.toX,
      y: points.toY,
      button: 'left',
      buttons: 0,
      clickCount: 1,
    })
  }
}

async function removeFirstRef(driver) {
  await driver.click('[data-mask-ref-row] button[aria-label^="Remove"]')
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Remove')`,
    WAIT_MS,
    'the remove reference dialog',
  )
  await driver.clickText('Remove')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-ref-row]').length === 0`,
    WAIT_MS,
    'the references row to clear',
  )
}

async function refAreasCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask ref areas')

  try {
    await openMaskOnGeneration(context, 'place references on the mask')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-media-drag] button[aria-pressed]')`,
      15_000,
      'a picker tile to click',
    )

    await driver.click('[data-mask-picker] [data-media-drag] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-ref-row]').length === 1`,
      15_000,
      'a centered area for the clicked reference',
    )

    const clicked = await areaRect(driver)
    const numbers = await driver.evaluate(`(() => {
      return {
        tile: document.querySelector('[data-mask-ref-area-numbers]')?.innerText ?? '',
        area: document.querySelector('[data-mask-area-rect] [data-mask-area-number]')?.innerText ?? '',
      }
    })()`)

    if (clicked === null || Math.abs(clicked.centerX - 50) > 2) {
      throw new Error(`The clicked ref area is ${JSON.stringify(clicked)}`)
    }

    if (numbers.tile === '' || numbers.tile.trim() !== numbers.area.trim()) {
      throw new Error(`The ref tile shows ${JSON.stringify(numbers)}`)
    }

    await realDragTo(driver, '[data-mask-ref-row]', '[data-mask-image-box]', 0.2, 0.2)
    await driver.waitFor(
      `(() => {
        const node = document.querySelector('[data-mask-area-rect]')
        return node !== null && parseFloat(node.style.left) < 30
      })()`,
      15_000,
      'the moved area',
    )

    const moved = await areaRect(driver)

    if (
      moved === null ||
      Math.abs(moved.centerX - 0.2 * 100) > 2 ||
      Math.abs(moved.centerY - 0.2 * 100) > 2
    ) {
      throw new Error(`The row drag moved the area to ${JSON.stringify(moved)}`)
    }

    await removeFirstRef(driver)

    await realDragTo(
      driver,
      '[data-mask-picker] [data-media-drag]',
      '[data-mask-refs-area]',
      0.5,
      0.5,
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-ref-row]').length === 1`,
      15_000,
      'a centered area for the dropped reference',
    )

    const rowDropped = await areaRect(driver)

    if (rowDropped === null || Math.abs(rowDropped.centerX - 50) > 2) {
      throw new Error(`The refs row drop placed the area at ${JSON.stringify(rowDropped)}`)
    }

    await removeFirstRef(driver)

    await realDragTo(
      driver,
      '[data-mask-picker] [data-media-drag]',
      '[data-mask-image-box]',
      0.5,
      0.5,
      { expectGhost: true },
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-ref-row]').length === 1`,
      15_000,
      'an area for the image drop',
    )

    const imageDropped = await areaRect(driver)

    if (
      imageDropped === null ||
      Math.abs(imageDropped.centerX - 50) > 2 ||
      Math.abs(imageDropped.centerY - 50) > 2
    ) {
      throw new Error(`The image drop placed the area at ${JSON.stringify(imageDropped)}`)
    }
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function openMaskOnGeneration(context, prompt) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectCustomModel(driver)
  await setPrompt(driver, prompt)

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
}

async function closeMaskEditor(driver) {
  await driver.clickText('Cancel')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-discard]') || !window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the discard dialog or a closed editor',
  )

  if (await driver.evaluate(`window.__e2e.exists('[data-mask-discard]')`)) {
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
    return Array.from(group.querySelectorAll('button[aria-label]')).map((node) => {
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
    return Array.from(group.querySelectorAll('button[aria-label]')).map((node) => {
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

async function maskEngineRow(driver) {
  return driver.evaluate(`(() => {
    const row = document.querySelector('[data-mask-engine-row]')
    if (row === null) return null
    const group = document.querySelector('[data-mask-bar] [data-mask-group]')
    return {
      disabled: row.getAttribute('aria-disabled'),
      belowToolbar:
        group !== null && row.getBoundingClientRect().top >= group.getBoundingClientRect().bottom,
      hasSelect: row.querySelector('[data-model-select]') !== null,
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
    const engine = await maskEngineRow(driver)

    if (
      engine === null ||
      !engine.hasSelect ||
      engine.disabled !== 'true' ||
      !engine.belowToolbar
    ) {
      throw new Error(`The segment engine row is ${JSON.stringify(engine)}`)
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
      const current = await maskEngineRow(driver)

      if (JSON.stringify(rects) !== JSON.stringify(rectsBefore)) {
        throw new Error(`The tool buttons moved when ${label} was selected`)
      }

      if (JSON.stringify(widths) !== JSON.stringify(widthsBefore)) {
        throw new Error(`The toolbar resized when ${label} was selected: ${JSON.stringify(widths)}`)
      }

      if (current === null || current.disabled !== String(label !== 'Segment')) {
        throw new Error(`The segment engine row is ${JSON.stringify(current)} with ${label}`)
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

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/generator/references/**']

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
  },
  {
    name: 'mask-mode/session-state',
    run: maskSessionCase,
  },
]
