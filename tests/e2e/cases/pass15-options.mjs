import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 15_000

function measureRow(selector) {
  return `(() => {
    const row = document.querySelector(${JSON.stringify(selector)})
    if (row === null) return null
    const rect = row.getBoundingClientRect()
    const style = getComputedStyle(row)
    return {
      right: rect.right,
      width: rect.width,
      justify: style.justifyContent,
      wrap: style.flexWrap,
      buttons: [...row.querySelectorAll('button')].map((button) => {
        const box = button.getBoundingClientRect()
        return { right: box.right, width: box.width, grow: getComputedStyle(button).flexGrow }
      }),
    }
  })()`
}

async function checkRow(driver, selector, expectedCount) {
  const report = await driver.evaluate(measureRow(selector))

  if (report === null) {
    throw new Error(`No option row at ${selector}`)
  }

  if (!report.justify.endsWith('end')) {
    throw new Error(`${selector} is not right aligned: ${report.justify}`)
  }

  if (report.wrap !== 'wrap') {
    throw new Error(`${selector} does not wrap: ${report.wrap}`)
  }

  if (report.buttons.length < expectedCount) {
    throw new Error(`${selector} has ${String(report.buttons.length)} buttons`)
  }

  const last = report.buttons.at(-1)

  if (last === undefined || Math.abs(last.right - report.right) > 1) {
    throw new Error(`${selector} right edge misses by ${String((last?.right ?? 0) - report.right)}`)
  }

  for (const button of report.buttons) {
    if (button.grow !== '0') {
      throw new Error(`${selector} button grows: ${button.grow}`)
    }

    if (button.width >= report.width) {
      throw new Error(`${selector} button fills the row: ${String(button.width)}`)
    }
  }
}

async function optionFitCase(context) {
  const { driver } = context

  await openApp(context)
  await driver.waitFor(
    `window.__e2e.exists('[data-settings-row]')`,
    WAIT_MS,
    'the video settings row',
  )
  await checkRow(driver, '[data-settings-row]', 3)
  console.log(`# screenshot ${await driver.captureScreenshot('p15-option-video-settings')}`)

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
  await checkRow(driver, '[data-video-tool-settings]', 2)
  console.log(`# screenshot ${await driver.captureScreenshot('p15-option-video-tool')}`)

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
    `window.__e2e.exists('[data-image-controls]')`,
    WAIT_MS,
    'the image tool controls',
  )
  await checkRow(driver, '[data-image-controls]', 2)
  console.log(`# screenshot ${await driver.captureScreenshot('p15-option-image-tool')}`)
}

export const widths = [1440]

export const globs = [
  'src/features/generator/options/**',
  'src/features/generator/panel/**',
  'src/features/image-generator/ToolBarControls.tsx',
]

export const pass15OptionsCases = [
  {
    name: 'pass15/option-fit',
    run: optionFitCase,
    needsSeed: false,
  },
]
