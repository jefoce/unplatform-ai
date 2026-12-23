import { captureDpr2, gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const FOOTER_HEIGHT_PX = 36

function upscaleFooterHeights() {
  return "window.__e2e.all('[data-upscale-popover] [data-tool-cancel], [data-upscale-popover] [data-upscale-run]').map((node) => Math.round(node.getBoundingClientRect().height))"
}

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

async function chooseUpscale(driver) {
  const result = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
    if (item === undefined) return { found: false }
    if (item.disabled) return { found: true, disabled: true, text: item.innerText }
    item.click()
    return { found: true, clicked: true }
  })()`)

  if (!result.clicked) {
    throw new Error(`Upscale menu item not usable: ${JSON.stringify(result)}`)
  }
}

async function assertToolbarStaysVisible(driver) {
  const point = await driver.evaluate(`(() => {
    const panel = document.querySelector('[data-upscale-popover]')
    if (panel === null) return null
    const rect = panel.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('The upscale panel has no box')
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[data-slot="toolbar"]')
      if (toolbar === null) return false
      const hasTools = toolbar.querySelector('[aria-label="Tools"]') !== null
      const hasReference = [...toolbar.querySelectorAll('button')].some((button) => button.innerText.trim() === 'Reference')
      const style = getComputedStyle(toolbar)
      return hasTools && hasReference && style.opacity === '1' && style.pointerEvents === 'auto'
    })()`,
    WAIT_MS,
    'the stage toolbar to stay visible over the tool panel',
  )
}

function pickTargetScript(target) {
  return `(() => {
    const node = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((entry) => entry.innerText.trim().startsWith(${JSON.stringify(target)}))
    if (node === undefined) return false
    node.click()
    return true
  })()`
}

async function upscaleCase(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e upscale ${String(Date.now())}`)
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
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover',
    )

    const footerHeights = await driver.evaluate(upscaleFooterHeights())

    if (footerHeights.length !== 2 || footerHeights.some((height) => height !== FOOTER_HEIGHT_PX)) {
      throw new Error(`The upscale footer heights are ${JSON.stringify(footerHeights)}`)
    }

    await assertToolbarStaysVisible(driver)

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the popover to close on Escape',
    )

    await driver.waitFor(
      `document.activeElement !== null && document.activeElement.getAttribute('aria-label') === 'Tools'`,
      2_000,
      'focus to return to the Tools pill',
    )

    await driver.clickLabel('Tools')
    await driver.waitFor(
      `window.__e2e.exists('[data-tools-menu]')`,
      WAIT_MS,
      'the Tools menu again',
    )

    await chooseUpscale(driver)

    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover again',
    )

    const picked = await driver.evaluate(pickTargetScript('2x'))

    if (!picked) {
      throw new Error('The 2x target is missing')
    }

    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
        return button !== null && !button.disabled
      })()`,
      WAIT_MS,
      'an enabled Upscale button',
    )

    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the popover to close on run',
    )

    await driver.waitFor(
      `(() => {
        const badge = document.querySelector(${JSON.stringify(`${tile} [data-edit-badge]`)})
        return badge !== null && badge.innerText.trim() === '2'
      })()`,
      WAIT_MS,
      'the two-version badge',
    )

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (cover === undefined || cover.label !== 'Upscale 2x') {
      throw new Error(`The stack cover is ${JSON.stringify(cover)}`)
    }

    if (cover.width !== output.width * 2 || cover.height !== output.height * 2) {
      throw new Error(`The upscaled size is ${String(cover.width)}x${String(cover.height)}`)
    }

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-cover="true"]')
        return row !== null && row.innerText.includes('Upscale 2x')
      })()`,
      WAIT_MS,
      'the cover row in the edit strip',
    )

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-current="true"]')
        return row !== null && row.innerText.includes('Upscale 2x')
      })()`,
      WAIT_MS,
      'the new version selected in the edit strip',
    )

    console.log(`# screenshot ${await driver.captureScreenshot('A2')}`)
    await captureDpr2({
      driver,
      width,
      height,
      name: `tool-upscale-result-${String(width)}`,
    })

    console.log(
      `upscale ${String(width)}: badge 2, cover ${String(cover.width)}x${String(cover.height)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const upscaleCases = [
  {
    name: 'tools/upscale',
    run: upscaleCase,
  },
]
