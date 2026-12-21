import { captureDpr2, gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { applyMaskEditor, paintMaskStroke } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const STEPPER = '[data-demo-image-count]'
const INCREASE = 'button[aria-label="Increase image count"]'

async function selectModel(driver, id) {
  await driver.click('[data-demo-model-trigger="image"]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )

  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')
    if (row === null) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${id} model row`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function waitStepper(driver, isShown, label) {
  await driver.waitFor(
    isShown
      ? `window.__e2e.exists(${JSON.stringify(STEPPER)})`
      : `!window.__e2e.exists(${JSON.stringify(STEPPER)})`,
    WAIT_MS,
    label,
  )

  if (isShown) {
    return
  }

  const hasIncreaseButton = await driver.evaluate(
    `window.__e2e.exists(${JSON.stringify(INCREASE)})`,
  )

  if (hasIncreaseButton) {
    throw new Error(`The count stepper buttons are still rendered: ${label}`)
  }
}

async function countStepperPrompt(context) {
  const { driver, width, height } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-demo-model-trigger="image"]')`,
    WAIT_MS,
    'the image model chip',
  )

  await waitStepper(driver, false, 'the hidden stepper on the max-count-1 default model')
  await captureDpr2({
    driver,
    width,
    height,
    name: `image-count-max-one-${String(width)}`,
  })

  await selectModel(driver, 'muse-image-2')
  await waitStepper(driver, true, 'the stepper on the multi-image model')

  const reading = await driver.evaluate(
    `document.querySelector(${JSON.stringify(STEPPER)})?.textContent ?? ''`,
  )

  if (!reading.includes('/10')) {
    throw new Error(`The multi model stepper reads ${JSON.stringify(reading)}`)
  }

  await selectModel(driver, 'flux-3-1-image')
  await waitStepper(driver, false, 'the hidden stepper after switching to a max-count-1 model')

  await selectModel(driver, 'muse-image-2')
  await waitStepper(driver, true, 'the stepper after returning to a multi-image model')
  await captureDpr2({
    driver,
    width,
    height,
    name: `image-count-multi-${String(width)}`,
  })
}

async function countStepperMask(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e image count mask ${String(width)}`)
  context.recordId = record.id

  try {
    await openMaskOnGeneration(context, `e2e image count mask ${String(width)}`)
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-blending] button')`,
      WAIT_MS,
      'the Blending chip in mask mode',
    )
    await waitStepper(driver, false, 'the hidden stepper in mask mode')
    await captureDpr2({
      driver,
      width,
      height,
      name: `image-count-mask-${String(width)}`,
    })

    await driver.clickLabel('Remove mask')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask card to clear',
    )
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-blending]')`,
      WAIT_MS,
      'the Blending chip to leave mask mode',
    )
    await waitStepper(driver, true, 'the stepper after leaving mask mode')

    const count = await driver.evaluate(
      `document.querySelector(${JSON.stringify(STEPPER)})?.getAttribute('data-demo-image-count') ?? ''`,
    )

    if (count !== '1') {
      throw new Error(`The restored stepper count is ${JSON.stringify(count)}`)
    }
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/image-generator/**',
  'src/core/presets/image/**',
  'src/core/mask/**',
]

export const imageCountStepperCases = [
  {
    name: 'image/count-stepper-prompt',
    run: countStepperPrompt,
    needsSeed: false,
  },
  {
    name: 'image/count-stepper-mask',
    run: countStepperMask,
    needsSeed: false,
  },
]
