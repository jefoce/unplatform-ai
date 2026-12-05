import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const TOLERANCE_PX = 1

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function dpr2(driver) {
  await driver.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await delay(500)
}

async function clickVisible(driver, selector) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible ${selector}`)
  }
}

const MEASURE_JS = (selector) => `(() => {
  const row = document.querySelector(${JSON.stringify(selector)})
  if (row === null) return null
  const buttons = [...row.querySelectorAll('button')].filter((button) => button.getClientRects().length > 0)
  return buttons.map((button) => {
    const rect = button.getBoundingClientRect()
    const style = getComputedStyle(button)
    const padLeft = Number.parseFloat(style.paddingLeft)
    const padRight = Number.parseFloat(style.paddingRight)
    const first = button.firstElementChild
    const last = button.lastElementChild
    const isSvg = (node) => node !== null && node.tagName.toLowerCase() === 'svg'
    let leadingLeft = null
    const hasTextLeading =
      button.firstChild !== null &&
      button.firstChild.nodeType === 3 &&
      button.firstChild.textContent.trim() !== ''
    if (hasTextLeading) {
      const range = document.createRange()
      range.selectNodeContents(button.firstChild)
      leadingLeft = range.getBoundingClientRect().left
    } else if (first !== null) {
      leadingLeft = first.getBoundingClientRect().left
    }
    const hasTrailingIcon = isSvg(last) && (hasTextLeading || last !== first)
    return {
      width: rect.width,
      left: rect.left,
      right: rect.right,
      padLeft,
      padRight,
      leadingLeft,
      trailingRight: hasTrailingIcon ? last.getBoundingClientRect().right : null,
      label: (button.getAttribute('aria-label') ?? button.textContent ?? '').trim().slice(0, 40),
    }
  })
})()`

async function assertSettingsRow(driver, selector, label) {
  const rows = await driver.evaluate(MEASURE_JS(selector))

  if (rows === null || rows.length === 0) {
    throw new Error(`${label}: no visible option buttons`)
  }

  const widths = rows.map((row) => {
    return row.width
  })
  const spread = Math.max(...widths) - Math.min(...widths)

  if (spread > TOLERANCE_PX) {
    throw new Error(`${label}: widths differ by ${spread.toFixed(2)}`)
  }

  for (const row of rows) {
    if (row.leadingLeft === null) {
      throw new Error(`${label} "${row.label}": no leading content`)
    }

    const expectedLeft = row.left + row.padLeft

    if (Math.abs(row.leadingLeft - expectedLeft) > TOLERANCE_PX) {
      throw new Error(
        `${label} "${row.label}": leading content at ${row.leadingLeft.toFixed(2)}, expected ${expectedLeft.toFixed(2)}`,
      )
    }

    if (row.trailingRight !== null) {
      const expectedRight = row.right - row.padRight

      if (Math.abs(row.trailingRight - expectedRight) > TOLERANCE_PX) {
        throw new Error(
          `${label} "${row.label}": chevron at ${row.trailingRight.toFixed(2)}, expected ${expectedRight.toFixed(2)}`,
        )
      }
    }

    console.log(
      `# ${label} "${row.label}" leading ${(row.leadingLeft - expectedLeft).toFixed(2)}px width ${row.width.toFixed(2)}`,
    )
  }
}

async function enterVideoTool(driver) {
  await clickVisible(driver, '[data-generator-panel] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
    WAIT_MS,
    'the video tool picker',
  )
  await clickVisible(driver, '[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool mode',
  )
}

async function optionIconsCase(context) {
  const { driver } = context

  await openApp(context)
  await dpr2(driver)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-settings-row]')`,
    WAIT_MS,
    'the video settings row',
  )
  await assertSettingsRow(driver, '[data-settings-row]', 'video settings')
  await enterVideoTool(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-settings]')`,
    WAIT_MS,
    'the video tool settings row',
  )
  await assertSettingsRow(driver, '[data-video-tool-settings]', 'video tool settings')
}

export const widths = [1440]

export const globs = ['src/features/generator/options/**', 'src/features/generator/panel/**']

export const pass16OptionsCases = [
  {
    name: 'pass16/option-icons',
    run: optionIconsCase,
  },
]
