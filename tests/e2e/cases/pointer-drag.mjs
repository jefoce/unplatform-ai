import { dropFile, gotoTab, openApp, PNG_1PX, resetLocal, setPrompt } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const PICKER_TILE = '[data-mask-picker] [data-picker-tile]'
const IMAGE_BOX = '[data-mask-image-box]'
const IMAGE_REFS = '[data-image-references]'
const REMOVE_REF = '[data-image-references] [aria-label^="Remove "]'

async function waitMediaPicker(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Close picker"]')`,
    WAIT_MS,
    'the media picker',
  )
}

/**
 * Clicks the visible node the source returns with real mouse events.
 * Uses the center, or the nearest point where an overlay does not cover it.
 */
async function clickTrusted(driver, source, message) {
  const point = await driver.waitFor(
    `(() => {
      const node = ${source}
      if (node === null || node === undefined) return null
      const rect = node.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return null
      const fractions = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]]
      for (const [fx, fy] of fractions) {
        const x = rect.left + rect.width * fx
        const y = rect.top + rect.height * fy
        const hit = document.elementFromPoint(x, y)
        if (hit !== null && (hit === node || node.contains(hit))) {
          return { x, y }
        }
      }
      return null
    })()`,
    WAIT_MS,
    message,
  )

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function clickText(driver, text) {
  await clickTrusted(
    driver,
    `(() => {
      const nodes = window.__e2e.all('button, [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"]')
      const node = nodes.find((item) => {
        return item.getClientRects().length > 0 &&
          (item.innerText.trim() === ${JSON.stringify(text)} || item.getAttribute('aria-label') === ${JSON.stringify(text)})
      })
      return node ?? null
    })()`,
    `the ${text} button`,
  )
}

async function pickerTab(driver, label) {
  await clickTrusted(
    driver,
    `(() => {
      const tabs = window.__e2e.all('button[aria-pressed]')
      const tab = tabs.find((node) => {
        return node.getClientRects().length > 0 && node.innerText.trim() === ${JSON.stringify(label)}
      })
      return tab ?? null
    })()`,
    `the ${label} picker tab`,
  )
}

async function clickSelector(driver, selector, message) {
  await clickTrusted(
    driver,
    `window.__e2e.all(${JSON.stringify(selector)}).find((node) => {
      return node.getClientRects().length > 0
    }) ?? null`,
    message,
  )
}

async function openImageTab(driver) {
  await clickSelector(driver, '[data-demo-workspace="image"]', 'the Image tab')
  await driver.waitFor(
    `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) [data-image-prompt-bar]')`,
    15_000,
    'the Image tab',
  )
}

async function clickFirstUse(driver) {
  await clickTrusted(
    driver,
    `(() => {
      const buttons = window.__e2e.all('button')
      const button = buttons.find((node) => {
        return node.getClientRects().length > 0 &&
          (node.getAttribute('aria-label') ?? '').startsWith('Use ')
      })
      return button ?? null
    })()`,
    'a generation tile',
  )
}

async function selectApiModel(driver) {
  await clickSelector(driver, '[data-image-prompt-bar] [data-model-chip]', 'the image model picker')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )

  await clickTrusted(
    driver,
    `(() => {
      const rows = window.__e2e.all('button')
      const row = rows.find((node) => {
        return node.getClientRects().length > 0 && node.innerText.includes('Nano Banana 2')
      })
      return row ?? null
    })()`,
    'the Nano Banana 2 model row',
  )

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function dragToPoint(driver, fromSelector, toSelector, fx, fy) {
  const points = await driver.evaluate(`(() => {
    const from = document.querySelector(${JSON.stringify(fromSelector)})
    const to = document.querySelector(${JSON.stringify(toSelector)})
    if (from === null || to === null) return null
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    return {
      fromX: a.left + a.width / 2,
      fromY: a.top + a.height / 2,
      toX: b.left + b.width * ${String(fx)},
      toY: b.top + b.height * ${String(fy)},
    }
  })()`)

  if (points === null) {
    throw new Error(`The drag source ${fromSelector} or target ${toSelector} is missing`)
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

  return { x: points.toX, y: points.toY }
}

async function dragToPointAndCancel(driver, fromSelector, toSelector, fx, fy) {
  const point = await dragToPoint(driver, fromSelector, toSelector, fx, fy)

  await driver.pressKey('Escape')
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function finishDrag(driver, point) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function areaCount(driver) {
  return driver.evaluate(`window.__e2e.all('[data-mask-area-rect]').length`)
}

async function areaCenter(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector('[data-mask-area-rect]')
    if (node === null) return null
    const left = parseFloat(node.style.left)
    const top = parseFloat(node.style.top)
    const width = parseFloat(node.style.width)
    const height = parseFloat(node.style.height)
    return { centerX: left + width / 2, centerY: top + height / 2 }
  })()`)
}

async function refIds(driver) {
  return driver.evaluate(`(() => {
    return window.__e2e.all('${IMAGE_REFS} [data-reference-id]').map((node) => {
      return node.dataset.referenceId
    })
  })()`)
}

async function pickerStageCase(context) {
  const { driver, server } = context

  await seedImage(server, 'e2e pointer stage')
  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await openImageTab(driver)
  await selectApiModel(driver)
  await setPrompt(driver, 'pointer drag')

  await clickSelector(driver, '[aria-label="Mask"]', 'the Mask button')
  await waitMediaPicker(driver)
  await pickerTab(driver, 'Generations')
  await clickFirstUse(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask card',
  )

  await clickSelector(driver, '[aria-label="Open mask"]', 'the Open mask button')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`, WAIT_MS, 'the editor')
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('${PICKER_TILE}') && window.__e2e.exists('${IMAGE_BOX}')`,
    WAIT_MS,
    'a picker tile and the image box',
  )
  await driver.waitFor(
    `(() => {
      const box = document.querySelector(${JSON.stringify(IMAGE_BOX)})
      const image = box === null ? null : box.querySelector('img')
      return box !== null && box.getBoundingClientRect().width > 0 &&
        image !== null && image.complete && image.naturalWidth > 0
    })()`,
    WAIT_MS,
    'the mask image to load',
  )
  await driver.evaluate(
    `new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve(true)
        })
      })
    })`,
  )

  const before = await areaCount(driver)
  const dropPoint = await dragToPoint(driver, PICKER_TILE, IMAGE_BOX, 0.3, 0.3)
  await finishDrag(driver, dropPoint)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === ${String(before + 1)}`,
    WAIT_MS,
    'the area from the dropped tile',
  )

  const area = await areaCenter(driver)

  if (area === null || Math.abs(area.centerX - 30) > 3 || Math.abs(area.centerY - 30) > 3) {
    throw new Error(`The dropped area is ${JSON.stringify(area)}`)
  }

  const beforeCancel = await areaCount(driver)
  await dragToPointAndCancel(driver, PICKER_TILE, IMAGE_BOX, 0.6, 0.6)
  const afterCancel = await areaCount(driver)

  if (afterCancel !== beforeCancel) {
    throw new Error(`Escape added an area: ${String(beforeCancel)} to ${String(afterCancel)}`)
  }

  await clickText(driver, 'Cancel')
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Discard')`,
    WAIT_MS,
    'the discard dialog',
  )
  await clickText(driver, 'Discard')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the closed editor',
  )
}

async function historyRefsCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e pointer history')
  const outputId = record.outputs[0]?.id

  if (outputId === undefined) {
    throw new Error('The seeded image has no output')
  }

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')

  await dropFile(driver, 'pointer-ref.png', 'image/png', PNG_1PX)
  await driver.waitFor(
    `window.__e2e.all('${REMOVE_REF}').length === 1`,
    WAIT_MS,
    'one image reference',
  )
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the seeded history card',
  )

  const dropPoint = await dragToPoint(driver, `#history-item-${outputId}`, IMAGE_REFS, 0.5, 0.5)
  await finishDrag(driver, dropPoint)
  await driver.waitFor(
    `window.__e2e.all('${REMOVE_REF}').length === 2`,
    WAIT_MS,
    'the dropped history reference',
  )

  const before = await refIds(driver)

  if (before.length < 2) {
    throw new Error(`The reference order is ${JSON.stringify(before)}`)
  }

  const first = before[0]
  const second = before[1]
  const reorderPoint = await dragToPoint(
    driver,
    `[data-reference-id="${first}"]`,
    `[data-reference-id="${second}"]`,
    0.5,
    0.5,
  )
  await finishDrag(driver, reorderPoint)
  await driver.waitFor(
    `(() => {
      const ids = window.__e2e.all('${IMAGE_REFS} [data-reference-id]').map((node) => node.dataset.referenceId)
      return ids[0] === ${JSON.stringify(second)}
    })()`,
    WAIT_MS,
    'the reordered references',
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/ui/use-pointer-drag.ts',
  'src/ui/pointer-drag-controller.ts',
  'src/features/shared/pointer-drag-payload.ts',
  'src/features/shared/references/**',
  'src/features/history/list/**',
  'src/features/generator/references/**',
  'src/features/image-generator/**',
  'src/features/tools/mask/**',
  'src/features/media-picker/**',
]

export const pointerDragCases = [
  {
    name: 'pointer-drag/mask-stage',
    run: pickerStageCase,
  },
  {
    name: 'pointer-drag/history-refs',
    run: historyRefsCase,
  },
]
