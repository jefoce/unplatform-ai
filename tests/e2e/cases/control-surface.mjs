import { gotoTab, openApp } from '../lib/dom.mjs'
import { auditField, clipPixels, rectOf } from '../lib/field-audit.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const COLOR_TOLERANCE = 2
const FILL_OFF_LIMIT = 0.25

function parseHex(value) {
  const hex = value.trim().replace('#', '')

  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ]
}

async function tokenRgb(driver, name) {
  const token = `--color-${name}`
  const value = await driver.evaluate(
    `getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(token)})`,
  )

  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Missing token ${token}`)
  }

  return parseHex(value)
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function openUpscaleTool(driver) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
    WAIT_MS,
    'the Tools group',
  )
  await clickVisible(driver, '[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-bar-primary]')`,
    WAIT_MS,
    'the tool bar Generate button',
  )
}

async function disabledSurfaceCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openUpscaleTool(driver)

  const state = await driver.evaluate(`(() => {
    const button = document.querySelector('[data-tool-bar-primary]')
    if (button === null) return null
    const style = getComputedStyle(button)
    return {
      disabled: button.disabled,
      animation: style.animationName,
    }
  })()`)

  if (state === null || !state.disabled) {
    throw new Error('The empty tool bar does not disable Generate')
  }

  if (state.animation !== 'none') {
    throw new Error(`The disabled Generate button still animates: ${state.animation}`)
  }

  const fill = await tokenRgb(driver, 'accent-disabled')
  const low = fill
  const high = fill
  const rect = await rectOf(driver, '[data-tool-bar-primary]')
  const pixels = await clipPixels(driver, rect, 2)
  // The label and its antialiasing are a minority. Every other pixel must sit
  // on the solid fill, so a stale neutral fill fails.
  let off = 0

  for (const pixel of pixels) {
    const isFill = pixel.every((channel, index) => {
      return channel >= low[index] - COLOR_TOLERANCE && channel <= high[index] + COLOR_TOLERANCE
    })

    if (!isFill) {
      off += 1
    }
  }

  const fraction = pixels.length === 0 ? 1 : off / pixels.length
  const fractionText = fraction.toFixed(4)

  console.log(
    `# control-surface disabled off-fill fraction ${fractionText} (limit ${String(FILL_OFF_LIMIT)})`,
  )

  await driver.captureScreenshot(`control-surface-disabled-${String(context.width)}`)

  if (fraction > FILL_OFF_LIMIT) {
    throw new Error(
      `The disabled fill is not bounded: off-fill fraction ${fractionText} above ${String(FILL_OFF_LIMIT)}`,
    )
  }
}

async function setSolidGlass(driver) {
  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(STORAGE_KEYS.glassLevel)}, JSON.stringify({ state: { level: 'off' }, version: 0 }))`,
  )
  await driver.reload()
  await driver.waitFor(
    `document.documentElement.dataset.glass === 'off'`,
    10_000,
    'the solid glass level',
  )
}

async function fieldGreenCase(context) {
  const { driver, width } = context

  await openApp(context)
  await setSolidGlass(driver)
  await auditField({ driver, tab: 'Image', width, shotName: 'control-surface-field-image' })
  await auditField({ driver, tab: 'Video', width, shotName: 'control-surface-field-video' })
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/image-generator/**',
  'src/features/generator/prompt/**',
  'src/ui/Button.tsx',
  'src/ui/accent-button.ts',
  'src/app/globals.css',
]

export const controlSurfaceCases = [
  {
    name: 'control-surface/disabled',
    run: disabledSurfaceCase,
  },
  {
    name: 'control-surface/field-green',
    run: fieldGreenCase,
  },
]
