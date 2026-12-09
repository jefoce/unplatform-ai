import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function chooseUpscale(driver) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Upscale menu item is not usable')
  }
}

async function upscaleRecordCount(server, record) {
  const tools = await server.api('/api/tools')

  return tools.filter((tool) => {
    return tool.role === 'upscale' && tool.source?.recordId === record.id
  }).length
}

async function doubleClickUpscaleCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e double upscale ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await chooseUpscale(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover] [data-upscale-run]')`,
      WAIT_MS,
      'the upscale run button',
    )

    // Two clicks in one task, before React can disable the button.
    await driver.evaluate(`(() => {
      const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
      if (button === null) return false
      button.click()
      button.click()
      return true
    })()`)

    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the popover to close on run',
    )

    // Let the second request, if any, land before counting.
    await sleep(1_500)

    const count = await upscaleRecordCount(server, record)

    if (count !== 1) {
      throw new Error(`A double click created ${String(count)} upscale runs`)
    }

    console.log('tools/double-submit: one upscale record for two clicks')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const globs = ['src/features/tools/**', 'src/app/api/tools/**']

export const doubleSubmitCases = [
  {
    name: 'tools/double-submit',
    run: doubleClickUpscaleCase,
  },
]
