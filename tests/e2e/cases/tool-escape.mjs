import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

async function versionCount(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`)

  return (stack.versions ?? []).length
}

async function openStage(context, tile) {
  const { driver } = context

  if (await driver.evaluate(`window.__e2e.exists('[aria-label="Tools"]')`)) {
    return
  }

  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
}

async function openMenu(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
}

async function clickMenuItem(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${label} menu item is not usable`)
  }
}

async function clickMattingEntry(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-tools-menu] [data-tools-entry="matting"]:not([disabled])')`,
    WAIT_MS,
    'the background remover entry',
  )
  await driver.click('[data-tools-menu] [data-tools-entry="matting"]')
}

async function assertEscapeKeepsVersions(context, params) {
  const { driver, server, tile, panel, open } = params
  const before = await versionCount(server, params.recordId)

  await openStage(context, tile)
  await openMenu(driver)
  await open(driver)
  await driver.waitFor(`window.__e2e.exists('${panel}')`, WAIT_MS, `the ${panel} panel`)

  if (!isNil(params.options)) {
    await params.options(driver)
  }

  await driver.pressKey('Escape')
  await driver.waitFor(`!window.__e2e.exists('${panel}')`, WAIT_MS, `the ${panel} to close`)

  const after = await versionCount(server, params.recordId)

  if (after !== before) {
    throw new Error(`Escape on ${panel} created a version: ${String(before)} to ${String(after)}`)
  }
}

function isNil(value) {
  return value === undefined || value === null
}

function pickUpscaleTarget(target) {
  return async (driver) => {
    const picked = await driver.evaluate(`(() => {
      const node = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((entry) => entry.innerText.trim().startsWith(${JSON.stringify(target)}))
      if (node === undefined) return false
      node.click()
      return true
    })()`)

    if (!picked) {
      throw new Error(`The ${target} upscale target is missing`)
    }
  }
}

function pickHardEdge(driver) {
  return driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-matting-popover] [role="radio"]')].find((entry) => entry.innerText.includes('Hard edge'))
    if (node === undefined) return false
    node.click()
    return true
  })()`)
}

async function toolEscapeCase(context, params) {
  const { tool } = params
  const { driver, server } = context
  const record = await seedImage(server, `e2e tool escape ${tool} ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)
  const base = { recordId: record.id, tile }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the seeded tile')

    await assertEscapeKeepsVersions(context, {
      ...base,
      panel: params.panel,
      open: params.open,
      options: params.options,
    })

    if (!isNil(params.options)) {
      await assertEscapeKeepsVersions(context, {
        ...base,
        panel: params.panel,
        open: params.open,
      })
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

function escapeCase(params) {
  return (context) => {
    return toolEscapeCase(context, params)
  }
}

export const widths = [1440, 2560]

export const toolEscapeCases = [
  {
    name: 'tools/escape-mask',
    run: escapeCase({
      tool: 'mask',
      panel: '[data-mask-editor]',
      open: (driver) => {
        return clickMenuItem(driver, 'Mask')
      },
    }),
  },
  {
    name: 'tools/escape-clean-up',
    run: escapeCase({
      tool: 'clean-up',
      panel: '[data-clean-up-submit]',
      open: (driver) => {
        return clickMenuItem(driver, 'Clean up')
      },
    }),
  },
  {
    name: 'tools/escape-upscale',
    run: escapeCase({
      tool: 'upscale',
      panel: '[data-upscale-popover]',
      open: (driver) => {
        return clickMenuItem(driver, 'Upscale')
      },
      options: pickUpscaleTarget('2x'),
    }),
  },
  {
    name: 'tools/escape-matting',
    run: escapeCase({
      tool: 'matting',
      panel: '[data-matting-popover]',
      open: clickMattingEntry,
      options: pickHardEdge,
    }),
  },
]
