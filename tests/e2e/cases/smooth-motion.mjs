import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(id) {
  return `#history-item-${id}`
}

async function openSmooth(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Smooth motion')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Smooth motion menu item is not usable')
  }

  await driver.waitFor(`window.__e2e.exists('[data-smooth-panel]')`, WAIT_MS, 'the Smooth panel')
}

async function smoothCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e smooth ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
      WAIT_MS,
      'the seeded video tile',
    )

    await driver.click(`${tileOf(record.id)} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Tools"]')`,
      WAIT_MS,
      'the video Tools pill',
    )
    await openSmooth(driver)

    const panel = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-smooth-panel]')
      if (root === null) return null
      const rows = [...root.querySelectorAll('[data-model-option]')].map((node) => node.innerText)
      const button = [...root.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Smooth')
      return {
        rows,
        isPanel: !root.className.includes('flex-wrap'),
        hasPrimary: button !== undefined,
        text: root.innerText,
      }
    })()`)

    const expected = ['2x', '4x', 'Slow motion']

    if (panel === null || !panel.isPanel || !panel.hasPrimary) {
      throw new Error(`The Smooth panel is wrong: ${JSON.stringify(panel)}`)
    }

    for (const label of expected) {
      if (!panel.rows.some((row) => row.startsWith(label))) {
        throw new Error(`The Smooth panel has no ${label} row`)
      }
    }

    if (!panel.text.includes('Slow motion removes the sound')) {
      throw new Error('The Smooth panel has no slow motion note')
    }
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**']

export const smoothMotionCases = [
  {
    name: 'tools/smooth-motion',
    run: smoothCase,
  },
]
