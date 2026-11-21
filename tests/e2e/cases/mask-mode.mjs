import { gotoTab, openApp, pickerTab, resetLocal, waitPicker } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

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

async function maskModeCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e mask mode ${String(width)}`)

  try {
    await openApp(context)
    await resetLocal(driver, ['unplatform-ai:image-draft'])
    await gotoTab(driver, 'Image')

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
