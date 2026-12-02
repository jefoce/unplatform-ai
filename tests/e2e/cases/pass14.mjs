import sharp from 'sharp'

import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const GREEN_LIMIT = 8
const COLOR_TOLERANCE = 2

function parseRgb(value) {
  const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)

  if (match === null) {
    throw new Error(`Unreadable color: ${value}`)
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])]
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
      background: style.backgroundColor,
      animation: style.animationName,
    }
  })()`)

  if (state === null || !state.disabled) {
    throw new Error('The empty tool bar does not disable Generate')
  }

  if (state.animation !== 'none') {
    throw new Error(`The disabled Generate button still animates: ${state.animation}`)
  }

  const expected = parseRgb(state.background)
  const rect = await rectOf(driver, '[data-tool-bar-primary]')
  const pixels = await clipPixels(driver, rect, 2)
  // The label and its antialiasing are a minority. The opaque fill must dominate.
  const counts = new Map()

  for (const pixel of pixels) {
    const key = pixel.join(',')

    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  let dominant = ''
  let best = 0

  for (const [key, count] of counts) {
    if (count > best) {
      best = count
      dominant = key
    }
  }

  const off = dominant.split(',').some((channel, index) => {
    return Math.abs(Number(channel) - expected[index]) > COLOR_TOLERANCE
  })

  if (off) {
    throw new Error(
      `The disabled fill is not opaque: ${dominant} instead of ${JSON.stringify(expected)}`,
    )
  }

  await driver.captureScreenshot(`pass14-disabled-${String(context.width)}`)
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
  const generate = await driver.evaluate(`(() => {
    const node = document.querySelector('[data-landmark="generate-action"]')
    if (node === null) return null
    const box = node.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })()`)
  const pixels = await clipPixels(driver, rect)
  const width = Math.round(rect.width)
  let worst = { green: Number.NEGATIVE_INFINITY, pixel: null, x: 0, y: 0 }

  pixels.forEach((pixel, index) => {
    const x = rect.x + (index % width)
    const y = rect.y + Math.floor(index / width)

    if (generate !== null && isInside(generate, { x, y })) {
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
