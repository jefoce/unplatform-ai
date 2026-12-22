import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const TOLERANCE_PX = 1
const VIDEO_SETTINGS = '[data-settings-row]'
const TOOL_SETTINGS = '[data-video-tool-settings] > div:first-child'

function readRow(selector) {
  return `(() => {
    const row = document.querySelector(${JSON.stringify(selector)})
    if (row === null) return null
    return [...row.querySelectorAll(':scope > button')]
      .filter((node) => node.getClientRects().length > 0)
      .map((node) => {
        const rect = node.getBoundingClientRect()
        const label = node.querySelector('span.min-w-0.truncate')
        return {
          ariaLabel: node.getAttribute('aria-label') ?? '',
          text: (label ?? node).textContent.trim(),
          left: rect.left,
          top: rect.top,
          width: rect.width,
          buttonScrollWidth: node.scrollWidth,
          buttonClientWidth: node.clientWidth,
          labelScrollWidth: label === null ? null : label.scrollWidth,
          labelClientWidth: label === null ? null : label.clientWidth,
        }
      })
  })()`
}

async function waitRow(driver, selector, label) {
  await driver.waitFor(
    `(() => {
      const row = document.querySelector(${JSON.stringify(selector)})
      if (row === null) return false
      return [...row.querySelectorAll(':scope > button')].some((node) => node.getClientRects().length > 0)
    })()`,
    WAIT_MS,
    label,
  )
}

function groupRows(buttons) {
  const rows = []

  for (const button of buttons) {
    const row = rows.find((candidate) => {
      return Math.abs(candidate[0].top - button.top) <= TOLERANCE_PX
    })

    if (row === undefined) {
      rows.push([button])
      continue
    }

    row.push(button)
  }

  return rows
}

async function assertChipRows(driver, params) {
  const { selector, expectedRows, label } = params

  await waitRow(driver, selector, `${label} row`)

  const buttons = await driver.evaluate(readRow(selector))

  if (buttons === null) {
    throw new Error(`${label}: the chip row is missing`)
  }

  const rows = groupRows(buttons)
  const counts = rows.map((row) => {
    return row.length
  })

  if (JSON.stringify(counts) !== JSON.stringify(expectedRows)) {
    throw new Error(
      `${label}: expected rows ${JSON.stringify(expectedRows)}, saw ${JSON.stringify(counts)} for ${JSON.stringify(buttons)}`,
    )
  }

  const firstWidth = buttons[0].width

  for (const button of buttons) {
    if (Math.abs(button.width - firstWidth) > TOLERANCE_PX) {
      throw new Error(
        `${label}: ${button.ariaLabel} width ${String(button.width)} differs from ${String(firstWidth)}`,
      )
    }

    if (
      button.labelScrollWidth !== null &&
      button.labelScrollWidth > button.labelClientWidth + 0.5
    ) {
      throw new Error(
        `${label}: ${button.ariaLabel} label clips ${JSON.stringify({
          text: button.text,
          scrollWidth: button.labelScrollWidth,
          clientWidth: button.labelClientWidth,
        })}`,
      )
    }

    if (
      button.labelScrollWidth === null &&
      button.buttonScrollWidth > button.buttonClientWidth + 0.5
    ) {
      throw new Error(
        `${label}: ${button.ariaLabel} clips ${JSON.stringify({
          text: button.text,
          scrollWidth: button.buttonScrollWidth,
          clientWidth: button.buttonClientWidth,
        })}`,
      )
    }
  }

  return buttons
}

async function selectVideoModel(driver, id) {
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')`,
    WAIT_MS,
    `the ${id} model row`,
  )
  await driver.evaluate(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]').click()`,
  )
  await driver.waitFor(
    `!window.__e2e.exists('[data-model-menu]')`,
    WAIT_MS,
    'the model menu to close',
  )
}

async function depthMapCase(driver) {
  await driver.click('[data-generator-panel] [data-model-chip]')

  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="depth_map"]')`,
    WAIT_MS,
    'the depth map picker row',
  )
  await driver.click('[data-tool-picker-row="depth_map"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-settings]')`,
    WAIT_MS,
    'the depth map tool settings',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-settings] button[aria-label^="Depth:"]')`,
    WAIT_MS,
    'the depth map invert chip',
  )
}

async function runCase(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Video')

  await assertChipRows(driver, {
    selector: VIDEO_SETTINGS,
    expectedRows: [3],
    label: `Wan 3.0 settings ${String(width)}`,
  })
  console.log(
    `# proof ${await driver.captureScreenshot(`settings-chip-rows-wan-${String(width)}`)}`,
  )

  await selectVideoModel(driver, 'flux-3-1-video')
  await assertChipRows(driver, {
    selector: VIDEO_SETTINGS,
    expectedRows: [2, 2],
    label: `FLUX 3.1 Video settings ${String(width)}`,
  })
  console.log(
    `# proof ${await driver.captureScreenshot(`settings-chip-rows-flux-${String(width)}`)}`,
  )

  await depthMapCase(driver)
  const depthChips = await assertChipRows(driver, {
    selector: TOOL_SETTINGS,
    expectedRows: [3],
    label: `Depth map settings ${String(width)}`,
  })

  const detailChip = depthChips.find((chip) => chip.ariaLabel === 'Detail: Standard')

  if (detailChip === undefined || detailChip.text !== 'Fast') {
    throw new Error(`Depth map: detail chip does not show Fast in ${JSON.stringify(depthChips)}`)
  }

  const brightChip = depthChips.find((chip) => chip.ariaLabel === 'Depth: Near bright')

  if (brightChip === undefined || brightChip.text !== 'Bright') {
    throw new Error(`Depth map: invert chip does not show Bright in ${JSON.stringify(depthChips)}`)
  }

  console.log(
    `# proof ${await driver.captureScreenshot(`settings-chip-rows-depth-${String(width)}`)}`,
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/panel/**',
  'src/features/generator/options/**',
  'src/features/generator/generate/**',
  'src/core/tools/**',
  'src/features/tools/**',
]

export const settingsChipRowCases = [
  {
    name: 'options/settings-chip-rows',
    run: runCase,
    needsSeed: false,
    fresh: true,
  },
]
