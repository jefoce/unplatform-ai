import {
  dragPickerTileToStage,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const SIGNATURE = `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function deleteRecord(server, id) {
  const response = await fetch(`${server.baseUrl}/api/images/${id}`, {
    method: 'DELETE',
    headers: { cookie: `upai_session=${server.token}` },
  })

  if (!response.ok) {
    throw new Error(`DELETE /api/images/${id}: ${String(response.status)}`)
  }
}

async function readSignature(driver) {
  return driver.evaluate(SIGNATURE)
}

async function paintStroke(driver) {
  await driver.clickLabel('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null || rect.width < 50 || rect.height < 50) {
    throw new Error(`The mask canvas rect is ${JSON.stringify(rect)}`)
  }

  const startX = rect.x + rect.width * 0.55
  const startY = rect.y + rect.height * 0.6
  const endX = rect.x + rect.width * 0.85

  await driver.send('Page.bringToFront')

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
    await delay(20)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await delay(400)
}

async function openMaskOnGeneration(context, prompt) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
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

function selectedState(index) {
  return `window.__e2e.all('[data-mask-layer-row]')[${String(index)}]?.dataset.selected === 'true'`
}

async function clickLayer(driver, index) {
  const clicked = await driver.evaluate(`(() => {
    const row = window.__e2e.all('[data-mask-layer-row]')[${String(index)}]
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The layer row ${String(index)} is missing`)
  }

  await driver.waitFor(selectedState(index), 10_000, `the layer ${String(index + 1)} selected`)
  await delay(300)
}

async function maskKeyboardCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask layer keyboard select')

  try {
    await openMaskOnGeneration(context, 'select the second layer with the keyboard')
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

    await dragPickerTileToStage(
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

    await clickLayer(driver, 0)

    const firstBefore = await readSignature(driver)

    const focused = await driver.evaluate(`(() => {
      const row = window.__e2e.all('[data-mask-layer-row]')[1]
      if (row === undefined) return false
      row.focus()
      return document.activeElement === row
    })()`)

    if (!focused) {
      throw new Error('The second layer row cannot take focus')
    }

    await driver.pressKey('Enter')
    await driver.waitFor(selectedState(1), 10_000, 'the second layer selected by keyboard')
    await delay(300)

    if (await driver.evaluate(selectedState(0))) {
      throw new Error('The first layer stayed selected after the keyboard pick')
    }

    const secondBefore = await readSignature(driver)

    await paintStroke(driver)

    await clickLayer(driver, 0)

    const firstAfter = await readSignature(driver)

    if (firstAfter !== firstBefore) {
      throw new Error(
        `The first layer changed from ${firstBefore} to ${firstAfter} after painting the second`,
      )
    }

    await clickLayer(driver, 1)

    const secondAfter = await readSignature(driver)

    if (secondAfter === secondBefore) {
      throw new Error(`The second layer signature did not change: ${secondBefore}`)
    }

    console.log(`mask keyboard ${String(context.width)}: Enter selected the second layer`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/mask/**']

export const maskKeyboardCases = [
  {
    name: 'mask/keyboard-select',
    run: maskKeyboardCase,
  },
]
