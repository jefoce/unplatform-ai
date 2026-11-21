import { gotoTab, openApp, pickerTab, resetLocal, setPrompt, waitPicker } from '../lib/dom.mjs'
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

async function waitForImages(server, count) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const result = await server.api('/api/images')

    if (result.items.length >= count) {
      return result.items
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error(`Only ${String(count - 1)} images after the mask generation`)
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

    await driver.clickLabel('Add references')
    await waitPicker(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-picker-strip]')`,
      10_000,
      'the mask selected strip',
    )
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
      15_000,
      'a generation tile for a mask ref',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-picker-strip] img').length >= 1`,
      10_000,
      'one image in the mask selected strip',
    )
    await driver.clickLabel('Close picker')
    await driver.waitFor(
      `!window.__e2e.exists('[aria-label="Close picker"]')`,
      10_000,
      'the picker to close',
    )

    const disabledRemoves = await driver.evaluate(
      `window.__e2e.all('[aria-disabled="true"]').length`,
    )

    if (disabledRemoves < 1) {
      throw new Error('The mask extra remove control is not disabled')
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

    if (
      !actions.includes('Generate') ||
      actions.includes('Cut out') ||
      !actions.includes('Export mask')
    ) {
      throw new Error(`The generator mask action bar is ${JSON.stringify(actions)}`)
    }

    if (await driver.evaluate(`window.__e2e.exists('[data-mask-generate-reason]')`)) {
      throw new Error('The generator mask model shows a disabled reason')
    }

    await paintStroke(driver)

    const generated = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[data-mask-actions] button').find((node) => node.innerText.trim() === 'Generate')
      if (button === undefined || button.disabled) return false
      button.click()
      return true
    })()`)

    if (!generated) {
      throw new Error('The Generate button is missing or disabled')
    }

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after Generate',
    )

    await waitForImages(server, 2)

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

export const maskModeCases = [
  {
    name: 'mask-mode/reference-card',
    run: maskModeCase,
  },
]
