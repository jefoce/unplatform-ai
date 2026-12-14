import { gotoTab, openApp, pickerTab, resetLocal, setPrompt, setView } from '../lib/dom.mjs'
import { selectNoRefsImageModel, selectReservedRefsImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'
import { closeMaskEditor } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const KLEIN = 'FLUX 3 Klein'
const RESERVED_REASON = "Reserved Refs Image (local) can't use reference images for masks."

function modelSwitchButton() {
  return `document.querySelector('[data-mask-model-switch]')`
}

function hasUndoToastFor(title) {
  return `[...document.querySelectorAll('[data-sonner-toast]')].some((node) => {
    return node.innerText.includes('${title}') &&
      [...node.querySelectorAll('button')].some((button) => {
        return button.innerText.trim() === 'Undo'
      })
  })`
}

async function openMaskFromViewer(driver, outputId) {
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the seeded image tile',
  )
  await driver.click(`#history-item-${outputId} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="Tools"]')`,
    WAIT_MS,
    'the Tools pill',
  )
  await driver.click('[role="dialog"] [aria-label="Tools"]')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const opened = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Mask')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The Mask menu item is not usable')
  }

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask reference card',
  )
}

async function addFirstGenerationRef(driver) {
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
    WAIT_MS,
    'an enabled picker tile',
  )

  await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
    WAIT_MS,
    'the added mask reference',
  )
}

/**
 * Opening mask on a Klein record adopts the record model whichever model
 * the bar started with, shows the swap toast and adds references.
 */
async function assertViewerOpenUsesKlein(context, outputId, selectModel) {
  const { driver } = context

  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectModel(driver)
  await setPrompt(driver, 'paint the subject')
  await openMaskFromViewer(driver, outputId)

  if (await driver.evaluate(`window.__e2e.exists('[data-mask-model-header]')`)) {
    throw new Error('The editor showed a dead-end model header on a Klein record')
  }

  const chip = await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar] [data-model-chip]')?.innerText ?? ''`,
  )

  if (!chip.includes(KLEIN)) {
    throw new Error(`The bar model is not Klein: ${chip}`)
  }

  await driver.waitFor(hasUndoToastFor(KLEIN), WAIT_MS, 'the model swap toast with Undo')

  await addFirstGenerationRef(driver)
}

async function captureDpr2(driver, width, height) {
  await driver.setViewport(width, height, 2)
  await driver.waitFor(`window.devicePixelRatio === 2`, 10_000, 'the DPR 2 viewport')
  console.log(
    `# screenshot ${await driver.captureScreenshot(`mask-model-switch-${String(width)}`)}`,
  )
}

/**
 * The viewer open adopts Klein, and a model with no free area-ref slot still
 * offers the switch instead of a dead-end tooltip.
 */
async function maskModelSwitchCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e mask model switch ${String(Date.now())}`, {
    presetId: 'flux-3-image-klein',
  })
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)

    await assertViewerOpenUsesKlein(context, output.id, selectNoRefsImageModel)
    await captureDpr2(driver, width, height)
    await closeMaskEditor(driver)

    await assertViewerOpenUsesKlein(context, output.id, selectReservedRefsImageModel)
    await closeMaskEditor(driver)

    await selectReservedRefsImageModel(driver)
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-model-header]')`,
      WAIT_MS,
      'the model switch header',
    )

    const header = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-mask-model-header]')
      const button = ${modelSwitchButton()}
      return {
        text: root === null ? null : root.innerText,
        label: button === null ? null : button.innerText.trim(),
      }
    })()`)

    if (header.text === null || !header.text.includes(RESERVED_REASON)) {
      throw new Error(`The mask model header is wrong: ${JSON.stringify(header)}`)
    }

    if (header.label === null || !header.label.startsWith('Switch to ')) {
      throw new Error(`The mask model switch label is wrong: ${JSON.stringify(header)}`)
    }

    await driver.evaluate(
      `document.querySelectorAll('[data-sonner-toast]').forEach((node) => { node.style.visibility = 'hidden' })`,
    )

    console.log(`# screenshot ${await driver.captureScreenshot(`mask-warning-${String(width)}`)}`)

    await driver.click('[data-mask-model-switch]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-model-header]')`,
      WAIT_MS,
      'the header to clear after the switch',
    )

    await addFirstGenerationRef(driver)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const maskModelSwitchCases = [
  {
    name: 'mask/model-switch',
    run: maskModelSwitchCase,
  },
]
