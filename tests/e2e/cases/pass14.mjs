import sharp from 'sharp'

import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const GREEN_LIMIT = 8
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

async function clipPixels(driver, rect, inset = 0) {
  const clip = {
    x: Math.round(rect.x + inset),
    y: Math.round(rect.y + inset),
    width: Math.max(1, Math.round(rect.width - inset * 2)),
    height: Math.max(1, Math.round(rect.height - inset * 2)),
    scale: 1,
  }
  const shot = await driver.send('Page.captureScreenshot', { format: 'png', clip })
  const { data, info } = await sharp(Buffer.from(shot.data, 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true })
  const pixels = []

  for (let offset = 0; offset < data.length; offset += info.channels) {
    pixels.push([data[offset], data[offset + 1], data[offset + 2]])
  }

  return pixels
}

async function rectOf(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No element: ${selector}`)
  }

  return rect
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

  const from = await tokenRgb(driver, 'accent-disabled-from')
  const to = await tokenRgb(driver, 'accent-disabled-to')
  const low = from.map((channel, index) => {
    return Math.min(channel, to[index])
  })
  const high = from.map((channel, index) => {
    return Math.max(channel, to[index])
  })
  const rect = await rectOf(driver, '[data-tool-bar-primary]')
  const pixels = await clipPixels(driver, rect, 2)
  // The label and its antialiasing are a minority. Every other pixel must sit
  // between the two gradient ends, so a stale neutral fill fails.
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
    `# pass14 disabled off-fill fraction ${fractionText} (limit ${String(FILL_OFF_LIMIT)})`,
  )

  await driver.captureScreenshot(`pass14-disabled-${String(context.width)}`)

  if (fraction > FILL_OFF_LIMIT) {
    throw new Error(
      `The disabled fill is not bounded: off-fill fraction ${fractionText} above ${String(FILL_OFF_LIMIT)}`,
    )
  }
}

function isInside(rect, point) {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  )
}

async function auditField(context, tab) {
  const { driver } = context
  const shell = tab === 'Image' ? '[data-landmark="prompt-bar-shell"]' : '[data-prompt-card]'

  await gotoTab(driver, tab)
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(shell)})`, WAIT_MS, 'the prompt field')

  const rect = await rectOf(driver, shell)
  const excluded = await driver.evaluate(`(() => {
    const nodes = [
      ...document.querySelectorAll('[data-landmark="generate-action"]'),
      ...document.querySelectorAll('[data-landmark="generate-action"] button'),
    ]
    return nodes.map((node) => {
      const box = node.getBoundingClientRect()
      const left = Math.floor(box.x)
      const top = Math.floor(box.y)
      return {
        x: left,
        y: top,
        width: Math.ceil(box.x + box.width) - left,
        height: Math.ceil(box.y + box.height) - top,
      }
    })
  })()`)
  const pixels = await clipPixels(driver, rect)
  const width = Math.round(rect.width)
  let worst = { green: Number.NEGATIVE_INFINITY, pixel: null, x: 0, y: 0 }

  pixels.forEach((pixel, index) => {
    const x = rect.x + (index % width)
    const y = rect.y + Math.floor(index / width)

    // The compact button paints above its wrapper. Skip the button's own rect too.
    if (excluded.some((box) => isInside(box, { x, y }))) {
      return
    }

    const green = pixel[1] - Math.max(pixel[0], pixel[2])

    if (green > worst.green) {
      worst = { green, pixel, x, y }
    }
  })

  await driver.captureScreenshot(`pass14-field-${tab.toLowerCase()}-${String(context.width)}`)

  if (worst.green > GREEN_LIMIT) {
    throw new Error(
      `${tab} field pixel (${String(Math.round(worst.x))}, ${String(Math.round(worst.y))}) is too green: ${JSON.stringify(worst.pixel)}`,
    )
  }
}

async function fieldGreenCase(context) {
  await openApp(context)
  await auditField(context, 'Image')
  await auditField(context, 'Video')
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/image-generator/**',
  'src/features/generator/prompt/**',
  'src/ui/Button.tsx',
  'src/ui/accent-button.ts',
  'src/app/globals.css',
]

export const pass14Cases = [
  {
    name: 'pass14/disabled-surface',
    run: disabledSurfaceCase,
  },
  {
    name: 'pass14/field-green',
    run: fieldGreenCase,
  },
]
