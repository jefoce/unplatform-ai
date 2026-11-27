import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(id) {
  return `#history-item-${id}`
}

async function openBlur(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Blur background')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Blur background menu item is not usable')
  }

  await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
}

async function blurCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e blur ${String(Date.now())}`)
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
    await openBlur(driver)

    const panel = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-blur-panel]')
      if (root === null) return null
      const slider = root.querySelector('[role="slider"]')
      const button = [...root.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Apply')
      return {
        value: slider === null ? null : slider.getAttribute('aria-valuenow'),
        hasPrimary: button !== undefined,
      }
    })()`)

    if (panel === null || panel.value !== '40' || !panel.hasPrimary) {
      throw new Error(`The Blur panel is wrong: ${JSON.stringify(panel)}`)
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**']

export const blurBackgroundCases = [
  {
    name: 'tools/blur-background',
    run: blurCase,
  },
]
