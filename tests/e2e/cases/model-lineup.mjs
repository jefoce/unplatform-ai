import { captureDpr2, gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const IMAGE_CHIP = '[data-demo-model-trigger="image"]'
const VIDEO_CHIP = '[data-demo-model-trigger="video"]'

const NEW_IMAGE_IDS = [
  'gemini-nano-banana-3',
  'flux-3-1-image',
  'seedream-5-5',
  'minimax-h3-image',
  'muse-image-2',
]
const DEPRECATED_IMAGE_IDS = [
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image',
  'gpt-image-2',
  'flux-3-image-klein',
]
const NEW_VIDEO_IDS = [
  'flux-3-1-video',
  'happywan',
  'seedance-2.5-flash',
  'seedance-2.6',
  'seedance-2.0-mini',
  'gemini-omni-1.2-flash',
  'minimax-h3',
  'minimax-h3-max',
  'muse-video-2',
]
const DEPRECATED_VIDEO_IDS = ['wan-3.0-prime']

/**
 * Opens one model picker and waits until its rows are in the DOM.
 */
async function openPicker(driver, chipSelector) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(chipSelector)})`,
    WAIT_MS,
    'the model chip',
  )
  await driver.click(chipSelector)
  await driver.waitFor(
    `window.__e2e.all('[data-demo-model]').length > 0`,
    WAIT_MS,
    'the model picker rows',
  )
}

async function closePicker(driver) {
  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await driver.waitFor(
    `!window.__e2e.exists('[role="menu"], [data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the picker to close',
  )
}

/**
 * New presets show. Deprecated presets stay hidden.
 */
async function assertPickerIds(driver, present, absent) {
  for (const id of present) {
    await driver.waitFor(
      `window.__e2e.exists('[data-demo-model="${id}"]')`,
      WAIT_MS,
      `the picker row for ${id}`,
    )
  }

  for (const id of absent) {
    const count = await driver.evaluate(`window.__e2e.all('[data-demo-model="${id}"]').length`)

    if (count !== 0) {
      throw new Error(`The deprecated preset ${id} is still in the picker`)
    }
  }
}

async function pickerImage(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openPicker(driver, IMAGE_CHIP)
  await assertPickerIds(driver, NEW_IMAGE_IDS, DEPRECATED_IMAGE_IDS)
  await captureDpr2({
    driver,
    width,
    height,
    name: `model-picker-image-${String(width)}`,
  })
  await closePicker(driver)
}

async function pickerVideo(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await openPicker(driver, VIDEO_CHIP)
  await assertPickerIds(driver, NEW_VIDEO_IDS, DEPRECATED_VIDEO_IDS)
  await captureDpr2({
    driver,
    width,
    height,
    name: `model-picker-video-${String(width)}`,
  })
  await closePicker(driver)
}

/**
 * Reuse of Nano Banana 2 swaps the chip to 2.1 and shows the successor toast.
 */
async function reuseNanoBanana(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e nano banana reuse ${String(Date.now())}`, {
    presetId: 'gemini-3.1-flash-image',
    resolution: '1K',
  })
  const output = record.outputs[0]

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      WAIT_MS,
      'the Nano Banana 2 tile',
    )

    await driver.mouseClick(`#history-item-${output.id} [aria-label="More actions"]`)
    await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the more menu')
    await driver.clickText('Reuse prompt')

    await driver.waitFor(
      `(() => {
        const chip = document.querySelector(${JSON.stringify(IMAGE_CHIP)})
        return chip !== null && chip.innerText.includes('Nano Banana 2.1')
      })()`,
      WAIT_MS,
      'the Nano Banana 2.1 chip after reuse',
    )

    await driver.waitFor(
      `(() => {
        return [...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
          return node.innerText.includes('Nano Banana 2.1')
        })
      })()`,
      WAIT_MS,
      'the successor toast with the new model name',
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' })
  }
}

/**
 * One mock video run per new family finishes.
 */
async function newVideoFamilies(context) {
  const { server } = context
  const presets = [
    { presetId: 'flux-3-1-video', quality: 'high', resolution: '720p' },
    { presetId: 'happywan', quality: null, resolution: '720p' },
    { presetId: 'gemini-omni-1.2-flash', quality: null, resolution: '720p' },
    { presetId: 'minimax-h3', quality: null, resolution: '2K' },
  ]
  const created = []

  try {
    for (const { presetId, quality, resolution } of presets) {
      const record = await seedVideo(server, `e2e ${presetId} ${String(Date.now())}`, {
        presetId,
        quality,
        resolution,
        duration: 5,
      })

      if (record.status !== 'completed') {
        throw new Error(`${presetId} did not complete: ${record.status}`)
      }

      created.push(record.id)
    }
  } finally {
    for (const id of created) {
      await server.api(`/api/generations/${id}`, { method: 'DELETE' })
    }
  }
}

export const widths = [1440]

export const globs = ['src/core/presets/**']

export const modelLineupCases = [
  {
    name: 'models/picker-image-lineup',
    run: pickerImage,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'models/picker-video-lineup',
    run: pickerVideo,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'models/reuse-nano-banana',
    run: reuseNanoBanana,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'models/new-video-families',
    run: newVideoFamilies,
    needsSeed: false,
    fresh: true,
  },
]
