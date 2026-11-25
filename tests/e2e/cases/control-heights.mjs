import sharp from 'sharp'

import { gotoTab, openApp, openImagePicker, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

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

async function forceHover(driver, selector) {
  await driver.send('DOM.enable')
  await driver.send('CSS.enable')
  const { root } = await driver.send('DOM.getDocument', { depth: -1 })
  const { nodeId } = await driver.send('DOM.querySelector', { nodeId: root.nodeId, selector })

  if (nodeId === 0) {
    throw new Error(`No node for ${selector}`)
  }

  await driver.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
}

async function readRect(driver, selector) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

async function captureClip(driver, rect) {
  const { data } = await driver.send('Page.captureScreenshot', {
    format: 'png',
    clip: {
      x: Math.max(0, rect.x - 2),
      y: Math.max(0, rect.y - 2),
      width: rect.width + 4,
      height: rect.height + 4,
      scale: 1,
    },
  })

  return data
}

function differingPixels(rest, hover) {
  const count = Math.floor(Math.min(rest.length, hover.length) / 4)
  let differing = 0

  for (let index = 0; index < count; index += 1) {
    const offset = index * 4
    const isDifferent =
      rest[offset] !== hover[offset] ||
      rest[offset + 1] !== hover[offset + 1] ||
      rest[offset + 2] !== hover[offset + 2] ||
      rest[offset + 3] !== hover[offset + 3]

    if (isDifferent) {
      differing += 1
    }
  }

  return { count, differing }
}

/**
 * Forces `:hover` on the card and button with CDP, then compares the icon rect
 * and the button pixels before and after. Shared by the card icon check.
 */
export async function measureHoverIcon(params) {
  const { driver, cardSelector, buttonSelector, iconSelector } = params

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(buttonSelector)})`,
    15_000,
    'the card action',
  )

  const buttonRect = await readRect(driver, buttonSelector)
  const restRect = await readRect(driver, iconSelector)

  if (buttonRect === null || restRect === null) {
    throw new Error('The card action has no rect')
  }

  const restShot = await captureClip(driver, buttonRect)

  await forceHover(driver, cardSelector)
  await forceHover(driver, buttonSelector)
  await new Promise((resolve) => {
    setTimeout(resolve, 350)
  })

  const hoverRect = await readRect(driver, iconSelector)
  const hoverShot = await captureClip(driver, buttonRect)

  if (hoverRect === null) {
    throw new Error('The card action icon disappeared on hover')
  }

  const restPixels = await sharp(Buffer.from(restShot, 'base64')).ensureAlpha().raw().toBuffer()
  const hoverPixels = await sharp(Buffer.from(hoverShot, 'base64')).ensureAlpha().raw().toBuffer()
  const pixels = differingPixels(restPixels, hoverPixels)

  return {
    restRect,
    hoverRect,
    dx: Math.round((hoverRect.x - restRect.x) * 100) / 100,
    dy: Math.round((hoverRect.y - restRect.y) * 100) / 100,
    pixels,
  }
}

const HOVER_CARD = '[id^="history-item-"] .group\\/card'
const HOVER_BUTTON = '[id^="history-item-"] [aria-label="More actions"]'
const HOVER_ICON = '[id^="history-item-"] [aria-label="More actions"] svg'

async function hoverIcons(context) {
  const { driver, server } = context

  await seedVideo(server, `e2e hover icons ${String(Date.now())}`)
  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists('[id^="history-item-"]')`, 20_000, 'the history tile')

  const result = await measureHoverIcon({
    driver,
    cardSelector: HOVER_CARD,
    buttonSelector: HOVER_BUTTON,
    iconSelector: HOVER_ICON,
  })

  console.log(`# hover-icons ${JSON.stringify(result)}`)

  if (result.pixels.count === 0) {
    throw new Error('The hover capture is empty')
  }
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
  {
    name: 'control-heights/hover-icons',
    run: hoverIcons,
  },
]
