import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 20_000
const TOLERANCE_PX = 1
const TOOL_ROW = '[data-landmark="tool-bar-controls"] [data-image-controls]'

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

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
}

function measureRow(selector) {
  return `(() => {
    const row = document.querySelector(${JSON.stringify(selector)})
    if (row === null) return null
    const rect = row.getBoundingClientRect()
    const style = getComputedStyle(row)
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      justify: style.justifyContent,
      gap: Number.parseFloat(style.columnGap),
      buttons: [...row.querySelectorAll('button')].map((button) => {
        const box = button.getBoundingClientRect()
        const buttonStyle = getComputedStyle(button)
        const first = button.firstElementChild
        const last = button.lastElementChild
        const hasTextLeading =
          button.firstChild !== null &&
          button.firstChild.nodeType === 3 &&
          button.firstChild.textContent.trim() !== ''
        let leadingLeft = null
        if (hasTextLeading) {
          const range = document.createRange()
          range.selectNodeContents(button.firstChild)
          leadingLeft = range.getBoundingClientRect().left
        } else if (first !== null) {
          leadingLeft = first.getBoundingClientRect().left
        }
        const isSvg = last !== null && last.tagName.toLowerCase() === 'svg'
        const hasTrailingIcon = isSvg && (hasTextLeading || last !== first)
        return {
          left: box.left,
          right: box.right,
          width: box.width,
          padLeft: Number.parseFloat(buttonStyle.paddingLeft),
          padRight: Number.parseFloat(buttonStyle.paddingRight),
          leadingLeft,
          trailingRight: hasTrailingIcon ? last.getBoundingClientRect().right : null,
        }
      }),
    }
  })()`
}

function measurePanel(selector) {
  return `(() => {
    const panel = document.querySelector(${JSON.stringify(selector)})
    if (panel === null) return null
    const rect = panel.getBoundingClientRect()
    const style = getComputedStyle(panel)
    const left = Number.parseFloat(style.paddingLeft)
    const right = Number.parseFloat(style.paddingRight)
    return { left: rect.left + left, width: panel.clientWidth - left - right }
  })()`
}

function assertLeftAligned(label, report) {
  if (report.justify.endsWith('end')) {
    throw new Error(`${label} is right aligned: ${report.justify}`)
  }
}

async function checkRow(driver, selector, expectedCount, panelSelector) {
  const report = await driver.evaluate(measureRow(selector))

  if (report === null) {
    throw new Error(`No option row at ${selector}`)
  }

  assertLeftAligned(selector, report)

  if (report.buttons.length < expectedCount) {
    throw new Error(`${selector} has ${String(report.buttons.length)} buttons`)
  }

  const first = report.buttons[0]

  for (const button of report.buttons) {
    if (Math.abs(button.width - first.width) > TOLERANCE_PX) {
      throw new Error(
        `${selector} widths differ: ${String(first.width)} and ${String(button.width)}`,
      )
    }

    if (button.leadingLeft === null) {
      throw new Error(`${selector} has a button with no leading content`)
    }

    const expectedLeft = button.left + button.padLeft

    if (Math.abs(button.leadingLeft - expectedLeft) > TOLERANCE_PX) {
      throw new Error(
        `${selector} content sits ${String(button.leadingLeft - expectedLeft)}px off the button padding`,
      )
    }

    if (button.trailingRight !== null) {
      const expectedRight = button.right - button.padRight

      if (Math.abs(button.trailingRight - expectedRight) > TOLERANCE_PX) {
        throw new Error(
          `${selector} chevron sits ${String(button.trailingRight - expectedRight)}px off the right padding`,
        )
      }
    }
  }

  if (panelSelector === undefined) {
    return
  }

  const panel = await driver.evaluate(measurePanel(panelSelector))

  if (panel === null) {
    throw new Error(`No panel at ${panelSelector}`)
  }

  if (Math.abs(report.width - panel.width) > TOLERANCE_PX) {
    throw new Error(`${selector} width ${String(report.width)} misses panel ${String(panel.width)}`)
  }

  if (Math.abs(report.left - panel.left) > TOLERANCE_PX) {
    throw new Error(
      `${selector} starts ${String(report.left - panel.left)}px off the panel padding`,
    )
  }

  console.log(
    `# ${selector} widths ${report.buttons.map((button) => button.width.toFixed(1)).join('/')} row ${report.width.toFixed(1)} panel ${panel.width.toFixed(1)}`,
  )
}

async function checkDetails(driver, recordId) {
  const scope = `[data-demo-record="${recordId}"]`
  const report = await driver.evaluate(`(() => {
    const panel = document.querySelector(${JSON.stringify(`${scope} [data-details-panel]`)})
    const row = document.querySelector(${JSON.stringify(`${scope} [data-details-settings]`)})
    if (panel === null || row === null) return null
    const panelRect = panel.getBoundingClientRect()
    const style = getComputedStyle(panel)
    const rowRect = row.getBoundingClientRect()
    const first = row.firstElementChild
    return {
      panelLeft: panelRect.left + Number.parseFloat(style.paddingLeft),
      rowLeft: rowRect.left,
      justify: getComputedStyle(row).justifyContent,
      firstLeft: first === null ? null : first.getBoundingClientRect().left,
      badges: row.children.length,
    }
  })()`)

  if (report === null) {
    throw new Error('No details badges')
  }

  if (report.badges < 2) {
    throw new Error(`details show ${String(report.badges)} badges`)
  }

  assertLeftAligned('details badges', report)

  if (Math.abs(report.rowLeft - report.panelLeft) > TOLERANCE_PX) {
    throw new Error(
      `details badges start ${String(report.rowLeft - report.panelLeft)}px off the panel padding`,
    )
  }

  if (report.firstLeft !== null && Math.abs(report.firstLeft - report.rowLeft) > TOLERANCE_PX) {
    throw new Error(
      `first details badge starts ${String(report.firstLeft - report.rowLeft)}px off the row`,
    )
  }

  console.log(
    `# details row ${report.rowLeft.toFixed(1)} panel ${report.panelLeft.toFixed(1)} first ${report.firstLeft === null ? 'none' : report.firstLeft.toFixed(1)} badges ${String(report.badges)} justify ${report.justify}`,
  )
}

async function checkPromptBar(driver) {
  const report = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(TOOL_ROW)})
    if (row === null) return null
    const rect = row.getBoundingClientRect()
    const first = row.firstElementChild
    return {
      left: rect.left,
      justify: getComputedStyle(row).justifyContent,
      gap: Number.parseFloat(getComputedStyle(row).columnGap),
      firstLeft: first === null ? null : first.getBoundingClientRect().left,
    }
  })()`)

  if (report === null) {
    throw new Error('No image tool controls')
  }

  assertLeftAligned('image tool controls', report)

  if (Math.abs(report.gap - 4) > TOLERANCE_PX) {
    throw new Error(`image tool controls gap is ${String(report.gap)}px`)
  }

  if (report.firstLeft !== null && Math.abs(report.firstLeft - report.left) > TOLERANCE_PX) {
    throw new Error(
      `first prompt chip starts ${String(report.firstLeft - report.left)}px off the left edge`,
    )
  }

  console.log(
    `# prompt row ${report.left.toFixed(1)} first ${report.firstLeft === null ? 'none' : report.firstLeft.toFixed(1)} gap ${String(report.gap)} justify ${report.justify}`,
  )
}

async function optionLayoutCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, 'e2e option layout', { resolution: '480p' })

  try {
    await openApp(context)
    await dpr2(driver)

    await gotoTab(driver, 'Video')
    await driver.waitFor(
      `window.__e2e.exists('[data-settings-row]')`,
      WAIT_MS,
      'the video settings row',
    )
    await checkRow(driver, '[data-settings-row]', 3, '[data-generator-panel]')
    await shoot(driver, 'option-layout-video-settings')

    await driver.click('[data-generator-panel] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
      WAIT_MS,
      'the video tool picker',
    )
    await driver.click('[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-settings]')`,
      WAIT_MS,
      'the video tool settings row',
    )
    await checkRow(driver, '[data-video-tool-settings]', 2, '[data-generator-panel]')
    await shoot(driver, 'option-layout-video-tool')

    await setView(driver, 'List')
    await driver.waitFor(
      `window.__e2e.exists('[data-demo-record="${record.id}"] [data-details-settings]')`,
      WAIT_MS,
      'the details badges',
    )
    await driver.evaluate(
      `document.querySelector('[data-demo-record="${record.id}"]').scrollIntoView({ block: 'center' })`,
    )
    await delay(500)
    await checkDetails(driver, record.id)
    await shoot(driver, 'option-layout-details')

    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar] [data-model-chip]')`,
      WAIT_MS,
      'the image model chip',
    )
    await driver.click('[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
      WAIT_MS,
      'the image tool picker',
    )
    await driver.click('[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(TOOL_ROW)})`,
      WAIT_MS,
      'the image tool controls',
    )
    await checkPromptBar(driver)
    await shoot(driver, 'option-layout-image-tool')
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride')
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/features/generator/options/**',
  'src/features/generator/panel/**',
  'src/features/history/details/**',
  'src/features/image-generator/ToolBarControls.tsx',
]

export const optionLayoutCases = [
  {
    name: 'options/option-fit',
    run: optionLayoutCase,
    needsSeed: false,
  },
]
