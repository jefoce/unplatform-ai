import { gotoTab, openApp, openImagePicker } from '../lib/dom.mjs'

const TOLERANCE = 0.5
const SHELL_PADDING = 4
const CONTROL_SELECTOR =
  'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], input[type="range"]'

function readSurface(elementExpression) {
  return `(() => {
    const surface = ${elementExpression}
    if (surface === null || surface === undefined) return null
    const isVisible = (node) => {
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && node.offsetParent !== null
    }
    const labelOf = (node) => {
      const label = node.getAttribute('aria-label') ?? node.innerText ?? node.tagName
      return label.trim().replace(/\\s+/g, ' ').slice(0, 32)
    }
    const heightOf = (node) => Math.round(node.getBoundingClientRect().height * 100) / 100
    const controls = [...surface.querySelectorAll(${JSON.stringify(CONTROL_SELECTOR)})]
      .filter(isVisible)
      .map((node) => ({ label: labelOf(node), height: heightOf(node) }))
    const groups = [...surface.querySelectorAll('[role="tablist"], .glass-control, .glass')]
      .filter((node) => node !== surface && isVisible(node))
      .map((node) => ({
        label: labelOf(node),
        height: heightOf(node),
        childCount: node.querySelectorAll(${JSON.stringify(CONTROL_SELECTOR)}).length,
      }))
      .filter((group) => group.childCount >= 2)
    return { controls, groups }
  })()`
}

function assertSurface(name, reading) {
  if (reading === null) {
    throw new Error(`Surface missing: ${name}`)
  }

  const heights = reading.controls.map((control) => {
    return control.height
  })

  if (heights.length === 0) {
    throw new Error(`Surface has no controls: ${name}`)
  }

  const spread = Math.max(...heights) - Math.min(...heights)

  if (spread > TOLERANCE) {
    const list = reading.controls
      .map((control) => {
        return `${control.label}=${String(control.height)}`
      })
      .join(', ')

    throw new Error(`${name} control heights differ by ${String(spread)}px: ${list}`)
  }

  const controlHeight = heights[0]

  for (const group of reading.groups) {
    const expected = controlHeight + SHELL_PADDING

    if (Math.abs(group.height - expected) > TOLERANCE) {
      throw new Error(
        `${name} group "${group.label}" is ${String(group.height)}px, expected ${String(expected)}px`,
      )
    }
  }

  return { name, controlHeight, controls: reading.controls, groups: reading.groups }
}

function report(name, reading) {
  console.log(`# ${name} ${JSON.stringify(assertSurface(name, reading))}`)
}

async function promptBar(context) {
  const { driver } = context

  await openApp(context)
  await driver.waitFor(`window.__e2e.exists('[data-prompt-footer]')`, 15_000, 'the prompt footer')

  report(
    'prompt-bar',
    await driver.evaluate(readSurface(`document.querySelector('[data-prompt-footer]')`)),
  )
}

const HISTORY_TOOLBAR = `(() => {
  const toolbars = [...document.querySelectorAll('div.h-14')]
  return toolbars.find((node) => node.querySelector('[role="tablist"]') !== null) ?? null
})()`

async function historyToolbar(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('div.h-14 [role="tablist"]')`,
    15_000,
    'the history toolbar',
  )

  report('history-toolbar', await driver.evaluate(readSurface(HISTORY_TOOLBAR)))
}

const PICKER_HEADER = `document.querySelector('[aria-label="Close picker"]')?.parentElement`

async function pickerHeader(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openImagePicker(driver)

  report('picker-header', await driver.evaluate(readSurface(PICKER_HEADER)))
}

export const controlHeightCases = [
  {
    name: 'control-heights/prompt-bar',
    run: promptBar,
  },
  {
    name: 'control-heights/history-toolbar',
    run: historyToolbar,
  },
  {
    name: 'control-heights/picker-header',
    run: pickerHeader,
  },
]
