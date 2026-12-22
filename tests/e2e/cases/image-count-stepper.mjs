import { captureDpr2, clickGenerate, gotoTab, openApp, resetLocal, setPrompt } from '../lib/dom.mjs'
import { applyMaskEditor, paintMaskStroke } from '../lib/mask.mjs'
import { seedImage, waitRecord } from '../lib/server.mjs'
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

async function firstImageId(server, prompt) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)
    const [record] = result.items

    if (record !== undefined) {
      return record.id
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 250)
    })
  }

  throw new Error(`No image record for ${prompt}`)
}

async function countStepperPrompt(context) {
  const { driver, server, width, height } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-demo-model-trigger="image"]')`,
    WAIT_MS,
    'the image model chip',
  )

  await waitStepper(driver, true, 'the stepper on the single-call default model')

  const initial = await driver.evaluate(
    `document.querySelector(${JSON.stringify(STEPPER)})?.textContent ?? ''`,
  )

  if (!initial.includes('/4')) {
    throw new Error(`The default model stepper reads ${JSON.stringify(initial)}`)
  }

  for (let index = 0; index < 3; index += 1) {
    await driver.click(INCREASE)
  }

  await driver.waitFor(
    `document.querySelector(${JSON.stringify(STEPPER)})?.getAttribute('data-demo-image-count') === '4'`,
    WAIT_MS,
    'the Nano Banana 2.1 count to reach four',
  )

  const four = await driver.evaluate(`(() => {
    const chip = document.querySelector(${JSON.stringify(STEPPER)})
    if (chip === null) return null
    const increase = chip.querySelector('button[aria-label="Increase image count"]')
    return {
      text: chip.innerText.trim(),
      disabled: increase?.disabled === true,
      title: increase?.getAttribute('title') ?? null,
    }
  })()`)

  if (
    four === null ||
    !four.text.includes('4/4') ||
    !four.disabled ||
    four.title !== 'At most 4 images'
  ) {
    throw new Error(`The Nano Banana 2.1 stepper did not stop at four ${JSON.stringify(four)}`)
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `image-count-four-${String(width)}`,
  })

  const prompt = `e2e nano banana four ${String(width)} ${String(Date.now())}`
  await setPrompt(driver, prompt)
  await clickGenerate(driver)

  const created = await waitRecord(
    server,
    '/api/images',
    await firstImageId(server, prompt),
    (item) => {
      return item.status === 'completed' && item.outputs.length === 4
    },
    'four Nano Banana 2.1 images',
  )

  if (created.outputs.length !== 4) {
    throw new Error(`Nano Banana 2.1 produced ${String(created.outputs.length)} images`)
  }

  await deleteRecord(server, created.id)

  await selectModel(driver, 'muse-image-2')
  await waitStepper(driver, true, 'the stepper on Muse Image 2')
  await selectModel(driver, 'flux-3-1-image')
  await waitStepper(driver, true, 'the stepper on the single-call FLUX model')
  const fluxReading = await driver.evaluate(
    `document.querySelector(${JSON.stringify(STEPPER)})?.textContent ?? ''`,
  )

  if (!fluxReading.includes('/4')) {
    throw new Error(`The FLUX stepper reads ${JSON.stringify(fluxReading)}`)
  }

  await selectModel(driver, 'muse-image-2')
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
