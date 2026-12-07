import { gotoTab, openApp, pickerTab, resetLocal, setPrompt, setView } from '../lib/dom.mjs'
import { selectNoRefsImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'
import { closeMaskEditor } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const MODEL_REASON = "No Refs Image (local) can't use reference images for masks."

function modelSwitchButton() {
  return `document.querySelector('[data-mask-model-switch]')`
}

async function openMaskFromViewer(driver, outputId) {
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the seeded image tile',
  )
  await driver.click(`#history-item-${outputId} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const opened = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Mask edit')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The Mask edit menu item is not usable')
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

/**
 * A zero reference model offers the switch and adds refs after the click.
 */
async function maskModelSwitchCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e mask model switch ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectNoRefsImageModel(driver)
    await setPrompt(driver, 'paint the subject')

    await openMaskFromViewer(driver, output.id)
    await closeMaskEditor(driver)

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

    if (header.text === null || !header.text.includes(MODEL_REASON)) {
      throw new Error(`The mask model header is wrong: ${JSON.stringify(header)}`)
    }

    if (header.label === null || !header.label.startsWith('Switch to ')) {
      throw new Error(`The mask model switch label is wrong: ${JSON.stringify(header)}`)
    }

    await driver.click('[data-mask-model-switch]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-model-header]')`,
      WAIT_MS,
      'the header to clear after the switch',
    )

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      WAIT_MS,
      'a picker tile after the switch',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      WAIT_MS,
      'the added mask reference',
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const maskModelSwitchCases = [
  {
    name: 'mask/model-switch',
    run: maskModelSwitchCase,
  },
]
