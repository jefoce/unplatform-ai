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

    const readTextWidths = () => {
      return driver.evaluate(`(() => {
        return window.__e2e.all('[data-restore-panel] [data-model-option]').map((node) => {
          const text = node.querySelector('[data-option-text]')
          return {
            title: node.innerText.trim().split('\\n')[0],
            width: text === null ? -1 : Math.round(text.getBoundingClientRect().width * 10) / 10,
          }
        })
      })()`)
    }

    const widthsBefore = await readTextWidths()

    const picked = await driver.evaluate(`(() => {
      const row = [...document.querySelectorAll('[data-restore-panel] [data-model-option]')].find((node) => {
        return node.innerText.trim().startsWith('Denoise') && !node.disabled
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error('The Denoise row did not take the click')
    }

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-restore-panel] [data-model-option][aria-checked="true"]')
        return row !== null && row.innerText.trim().startsWith('Denoise')
      })()`,
      WAIT_MS,
      'the Denoise selection',
    )

    const widthsAfter = await readTextWidths()

    for (const before of widthsBefore) {
      const after = widthsAfter.find((row) => {
        return row.title === before.title
      })

      if (after === undefined) {
        throw new Error(`The Restore row ${before.title} disappeared after selection`)
      }

      if (Math.abs(before.width - after.width) > 0.5) {
        throw new Error(
          `The Restore row ${before.title} text moved from ${String(before.width)} to ${String(after.width)}`,
        )
      }
    }

    console.log('check-column: the Restore row text kept its width after selection')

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
        const button = document.querySelector('[data-restore-panel] [data-tool-primary]')
        return button !== null && button.disabled === false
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
