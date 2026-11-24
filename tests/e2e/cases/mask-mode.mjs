import {
  dragPickerTileToStage,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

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
    await resetLocal(driver, ['unplatform-ai:image-draft'])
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
        const raw = window.localStorage.getItem('unplatform-ai:image-draft')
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
    await resetLocal(driver, ['unplatform-ai:image-draft'])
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
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-media-drag]')`,
      15_000,
      'a draggable picker tile',
    )

    await dragPickerTileToStage(driver, '[data-mask-picker] [data-media-drag]', '[data-mask-stage]')
    await driver.waitFor(
      `(() => {
        const area = document.querySelector('[data-mask-refs-area]')
        return area !== null && area.innerText.includes('Image 2')
      })()`,
      15_000,
      'the dropped reference in the references area',
    )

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

export const maskModeCases = [
  {
    name: 'mask-mode/reference-card',
    run: maskModeCase,
  },
  {
    name: 'mask-mode/drag-to-refs',
    run: maskDragCase,
  },
]
