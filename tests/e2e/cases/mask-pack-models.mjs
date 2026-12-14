import {
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  paintMaskStroke,
  selectCustomImageModel,
  selectStaleCustomImageModel,
  waitForMaskedRun,
} from '../lib/mask.mjs'
import { readImagePage, seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { closeMaskEditor } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'

/**
 * Mask models shipped by the provider pack, each a different transport.
 */
const PACK_MASK_MODELS = [
  'Qwen 2.1 Mask Areas',
  'Qwen 2.1 Object Mover',
  'Qwen 2.1 Object Remover',
  'Qwen 2.1 Head Swap',
]

/**
 * True while the bar's Mask button is missing, hidden or disabled.
 */
function maskButtonBlocked() {
  return `(() => {
    const button = document.querySelector('[data-mask-toggle]')
    if (button === null) return true
    return button.disabled || button.getClientRects().length === 0
  })()`
}

/**
 * Picks a pack mask model, proves the Mask button is enabled, then opens the
 * mask editor through the primary picker on a seeded generation.
 */
async function openPackMaskEditor(context, name, isStale = false) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')

  if (isStale) {
    await selectStaleCustomImageModel(driver, name)
  } else {
    await selectCustomImageModel(driver, name)
  }

  await driver.waitFor(`!${maskButtonBlocked()}`, WAIT_MS, `the Mask button for ${name}`)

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
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    `the mask editor for ${name}`,
  )
}

async function captureDpr2(driver, width, height) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor(`window.devicePixelRatio === 2`, 10_000, 'the DPR 2 viewport')
  console.log(`# screenshot ${await driver.captureScreenshot(`mask-pack-${String(width)}`)}`)
}

/**
 * Every pack mask model enables the bar's Mask button and opens the editor.
 * The mask body per transport is covered by the preset transport tests.
 */
async function maskPackModelCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e pack mask ${String(Date.now())}`, {})

  try {
    for (const name of PACK_MASK_MODELS) {
      await openPackMaskEditor(context, name)
      await closeMaskEditor(driver)
    }

    await openPackMaskEditor(context, 'Qwen 2.1 Mask Areas')
    await captureDpr2(driver, width, height)
    await closeMaskEditor(driver)

    await openStaleMaskRun(context, record)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

/**
 * A stale pack export keeps the Mask button enabled and still sends the mask.
 */
async function openStaleMaskRun(context, record) {
  const { driver, server } = context

  await openPackMaskEditor(context, 'Qwen 2.1 Mask Areas', true)
  await paintMaskStroke(driver)
  await applyMaskEditor(driver)
  await fillMaskAreaText(driver, 'make it natural')
  await clickGenerate(driver)

  const known = new Set()

  await waitForMaskedRun({
    server,
    sourceId: record.id,
    known,
    readPage: () => {
      return readImagePage(server)
    },
  })

  console.log(`mask pack stale model ${String(context.width)}: the run carried the mask`)
}

export const widths = [1440, 2560]

export const maskPackModelCases = [
  {
    name: 'mask/pack-models',
    run: maskPackModelCase,
  },
]
