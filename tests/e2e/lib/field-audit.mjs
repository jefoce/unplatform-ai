import sharp from 'sharp'

import { gotoTab } from './dom.mjs'

const WAIT_MS = 30_000

/**
 * Same green budget every field check shares.
 * The audit reads green as the green channel ahead of red and blue.
 */
export const GREEN_LIMIT = 8

export async function rectOf(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No element: ${selector}`)
  }

  return rect
}

export async function clipPixels(driver, rect, inset = 0) {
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

function isInside(rect, point) {
  return (
    point.x >= rect.x &&
    point.x < rect.x + rect.width &&
    point.y >= rect.y &&
    point.y < rect.y + rect.height
  )
}

/**
 * Screenshots a prompt field and fails on the worst green pixel.
 * The compact Generate button paints above its wrapper, so its rects are skipped.
 */
export async function auditField(params) {
  const { driver, tab, width, shotName } = params
  const shell = tab === 'Image' ? '[data-landmark="prompt-bar-shell"]' : '[data-prompt-card]'

  await gotoTab(driver, tab)
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(shell)})`, WAIT_MS, 'the prompt field')

  // The button widens as its price loads, so measure only once fonts and estimates settle.
  await driver.waitFor(
    `(() => {
      if (document.fonts.status !== 'loaded') return false
      const buttons = window.__e2e.all('[data-landmark="generate-action"] button[aria-busy="true"]')
      return buttons.every((node) => node.getClientRects().length === 0)
    })()`,
    WAIT_MS,
    'the prompt field to settle',
  )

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
  // The rounded panel corners show the feed behind. Sample the inset surface.
  const inset = 24
  const pixels = await clipPixels(driver, rect, inset)
  const pixelWidth = Math.max(1, Math.round(rect.width - inset * 2))
  const left = Math.round(rect.x + inset)
  const top = Math.round(rect.y + inset)
  let worst = { green: Number.NEGATIVE_INFINITY, pixel: null, x: 0, y: 0 }

  pixels.forEach((pixel, index) => {
    const x = left + (index % pixelWidth)
    const y = top + Math.floor(index / pixelWidth)

    if (excluded.some((box) => isInside(box, { x, y }))) {
      return
    }

    const green = pixel[1] - Math.max(pixel[0], pixel[2])

    if (green > worst.green) {
      worst = { green, pixel, x, y }
    }
  })

  await driver.captureScreenshot(`${shotName}-${String(width)}`)

  if (worst.green > GREEN_LIMIT) {
    throw new Error(
      `${tab} field pixel (${String(Math.round(worst.x))}, ${String(Math.round(worst.y))}) is too green: ${JSON.stringify(worst.pixel)}`,
    )
  }
}
