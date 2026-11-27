import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installBuiltinModel, seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

const ROWS = ['Faces', 'Denoise', 'Colorize']

function tileOf(id) {
  return `#history-item-${id}`
}

async function openRestore(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Restore')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Restore menu item is not usable')
  }

  await driver.waitFor(`window.__e2e.exists('[data-restore-panel]')`, WAIT_MS, 'the Restore panel')
}

async function restoreCase(context) {
  const { driver, server } = context
  await installBuiltinModel(server, 'nafnet-sidd')

  const record = await seedImage(server, `e2e restore ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tileOf(output.id)} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await openRestore(driver)

    await driver.waitFor(
      `[...document.querySelectorAll('[data-restore-panel] [data-model-option]')].some((node) => {
        return node.innerText.trim().startsWith('Denoise')
      })`,
      WAIT_MS,
      'the Denoise row',
    )

    const rows = await driver.evaluate(
      `window.__e2e.all('[data-restore-panel] [data-model-option]').map((node) => {
        return { text: node.innerText.trim(), isDisabled: node.disabled }
      })`,
    )

    for (const label of ROWS) {
      if (!rows.some((row) => row.text.startsWith(label))) {
        throw new Error(`The Restore panel has no ${label} row`)
      }
    }

    const denoise = rows.find((row) => {
      return row.text.startsWith('Denoise')
    })

    if (denoise === undefined || denoise.isDisabled) {
      throw new Error('The Denoise row is not enabled after its marker is installed')
    }

    await driver.waitFor(
      `(() => {
        const button = [...document.querySelectorAll('[data-restore-panel] button')].find((node) => node.innerText.trim() === 'Restore')
        return button !== undefined
      })()`,
      WAIT_MS,
      'the Restore primary button',
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**']

export const restoreCases = [
  {
    name: 'tools/restore',
    run: restoreCase,
  },
]
