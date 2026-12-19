import sharp from 'sharp'

import {
  clickLabelPrefix,
  gotoTab,
  openApp,
  pickerTab,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const DPR = 2
const OPAQUE_TOLERANCE = 2
const LUMA_MIN = 12
const GREEN_MIN = 10
const NEUTRAL_CHROMA = 10

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function dpr2(driver) {
  await driver.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: DPR,
    mobile: false,
  })
  await delay(500)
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

async function rectOf(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No element: ${selector}`)
  }

  return rect
}

function pixelBox(box) {
  return {
    left: Math.max(0, Math.round(box.left * DPR)),
    top: Math.max(0, Math.round(box.top * DPR)),
    width: Math.max(1, Math.round(box.width * DPR)),
    height: Math.max(1, Math.round(box.height * DPR)),
  }
}

function medianColor(data, channels) {
  const median = (offset) => {
    const values = []

    for (let index = 0; index < data.length; index += channels) {
      values.push(data[index + offset])
    }

    values.sort((left, right) => {
      return left - right
    })

    return values[Math.floor(values.length / 2)]
  }

  return { r: median(0), g: median(1), b: median(2) }
}

async function sampleColor(file, box) {
  const meta = await sharp(file).metadata()
  const region = pixelBox(box)
  const width = Math.min(region.width, meta.width - region.left)
  const height = Math.min(region.height, meta.height - region.top)
  const { data, info } = await sharp(file)
    .extract({ left: region.left, top: region.top, width, height })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return medianColor(data, info.channels)
}

function luma(color) {
  return 0.299 * color.r + 0.587 * color.g + 0.114 * color.b
}

// Samples the neutral surface beside the button, past any inline error chip.
function fieldSampleBox(rect, anchorLeft) {
  return {
    left: Math.max(0, anchorLeft - 28),
    top: rect.top + rect.height * 0.3,
    width: 16,
    height: Math.max(6, rect.height * 0.4),
  }
}

/**
 * Left edge of the field sample box, stepping left of an inline error chip beside the button.
 */
async function fieldAnchorLeft(driver, button, buttonRect) {
  const left = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(button)})].find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    const chips = window.__e2e
      .all('[data-error-indicator]')
      .map((chip) => chip.getBoundingClientRect())
      .filter((chip) => {
        return (
          chip.width > 0 &&
          chip.height > 0 &&
          chip.left < rect.left &&
          rect.left - chip.left < 100 &&
          chip.bottom > rect.top &&
          chip.top < rect.bottom
        )
      })
    if (chips.length === 0) return null
    return Math.min(...chips.map((chip) => chip.left))
  })()`)

  return left ?? buttonRect.left
}

function chroma(color) {
  return Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b)
}

function greenLead(color) {
  return color.g - Math.max(color.r, color.b)
}

function channelDiff(left, right) {
  return Math.max(
    Math.abs(left.r - right.r),
    Math.abs(left.g - right.g),
    Math.abs(left.b - right.b),
  )
}

function formatColor(color) {
  return `rgb(${String(color.r)}, ${String(color.g)}, ${String(color.b)})`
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

const IMAGE_BUTTON = '[data-image-prompt-bar] [data-landmark="generate-action"] button'
const VIDEO_BUTTON = '[data-generate-footer] [data-landmark="generate-action"] button'
const TOOL_BUTTON = '[data-video-tool-mode] [data-landmark="generate-action"] button'

async function waitForDisabled(driver, selector, label) {
  await driver.waitFor(
    `(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.getClientRects().length > 0)
      return button !== undefined && button.disabled === true
    })()`,
    WAIT_MS,
    `the disabled ${label}`,
  )
}

async function waitForEnabled(driver, selector, label) {
  await driver.waitFor(
    `(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.getClientRects().length > 0)
      return button !== undefined && button.disabled === false
    })()`,
    WAIT_MS,
    `the enabled ${label}`,
  )
}

async function withBackdrop(driver, button, color, name) {
  await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(button)})].find((entry) => entry.getClientRects().length > 0)
    if (node === undefined || node.parentElement === null) return false
    node.parentElement.style.backgroundColor = ${JSON.stringify(color)}
    node.parentElement.style.backgroundImage = 'none'
    return true
  })()`)

  return driver.captureScreenshot(name)
}

async function clearBackdrop(driver, button) {
  await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(button)})].find((entry) => entry.getClientRects().length > 0)
    if (node === undefined || node.parentElement === null) return
    node.parentElement.style.backgroundColor = ''
    node.parentElement.style.backgroundImage = ''
  })()`)
}

async function checkPalette(params) {
  const { driver, name, button } = params

  const buttonRect = await rectOf(driver, button)
  const file = await driver.captureScreenshot(`control-accent-${name}`)
  const anchorLeft = await fieldAnchorLeft(driver, button, buttonRect)
  const fill = await sampleColor(file, buttonRect)
  const fieldColor = await sampleColor(file, fieldSampleBox(buttonRect, anchorLeft))
  const fillLuma = luma(fill)
  const fieldLuma = luma(fieldColor)

  if (Math.abs(fillLuma - fieldLuma) < LUMA_MIN) {
    throw new Error(
      `control-accent ${name}: button fill ${formatColor(fill)} luma ${fillLuma.toFixed(1)} vs field ${formatColor(fieldColor)} luma ${fieldLuma.toFixed(1)}`,
    )
  }

  if (greenLead(fill) < GREEN_MIN) {
    throw new Error(`control-accent ${name}: button fill ${formatColor(fill)} is not green`)
  }

  if (chroma(fieldColor) > NEUTRAL_CHROMA) {
    throw new Error(`control-accent ${name}: field ${formatColor(fieldColor)} is not neutral`)
  }

  const lightFile = await withBackdrop(driver, button, '#ffffff', `control-accent-${name}-light`)
  const darkFile = await withBackdrop(driver, button, '#000000', `control-accent-${name}-dark`)
  const fillLight = await sampleColor(lightFile, buttonRect)
  const fillDark = await sampleColor(darkFile, buttonRect)

  await clearBackdrop(driver, button)

  if (
    channelDiff(fillLight, fill) > OPAQUE_TOLERANCE ||
    channelDiff(fillDark, fill) > OPAQUE_TOLERANCE
  ) {
    throw new Error(
      `control-accent ${name}: fill changed over a backdrop. base ${formatColor(fill)} light ${formatColor(fillLight)} dark ${formatColor(fillDark)}`,
    )
  }

  console.log(
    `# control-accent ${name} box ${Math.round(buttonRect.left)},${Math.round(buttonRect.top)} ${Math.round(buttonRect.width)}x${Math.round(buttonRect.height)} fill ${formatColor(fill)} luma ${fillLuma.toFixed(1)} field ${formatColor(fieldColor)} luma ${fieldLuma.toFixed(1)} opaque ${formatColor(fillLight)}/${formatColor(fillDark)}`,
  )
}

async function checkEnabled(driver, name, button) {
  await waitForEnabled(driver, button, name)
  const file = await driver.captureScreenshot(`control-accent-${name}-enabled`)
  const rect = await rectOf(driver, button)
  const fill = await sampleColor(file, rect)
  const glow = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(button)})].find((entry) => entry.getClientRects().length > 0)
    return node === undefined ? false : node.className.includes('accent-surface')
  })()`)

  if (!glow) {
    throw new Error(`control-accent ${name}: the enabled button lost the accent surface`)
  }

  console.log(
    `# control-accent ${name} enabled box ${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}x${Math.round(rect.height)} fill ${formatColor(fill)} luma ${luma(fill).toFixed(1)}`,
  )
}

async function accentCase(context) {
  const { driver, server } = context
  await seedVideo(server, `e2e accent ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await openApp(context)
  await dpr2(driver)

  await gotoTab(driver, 'Image')
  await waitForDisabled(driver, IMAGE_BUTTON, 'image prompt bar generate')
  await checkPalette({
    driver,
    name: 'image-disabled',
    button: IMAGE_BUTTON,
  })
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await checkEnabled(driver, 'image', IMAGE_BUTTON)

  await gotoTab(driver, 'Video')
  await waitForDisabled(driver, VIDEO_BUTTON, 'video panel generate')
  await checkPalette({
    driver,
    name: 'video-disabled',
    button: VIDEO_BUTTON,
  })
  await setPrompt(driver, 'A slow pan over a calm lake')
  await checkEnabled(driver, 'video', VIDEO_BUTTON)

  await enterVideoTool(driver)
  await waitForDisabled(driver, TOOL_BUTTON, 'video tool generate')
  await checkPalette({
    driver,
    name: 'video-tool-disabled',
    button: TOOL_BUTTON,
  })

  await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Video generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label]').some((node) => (node.getAttribute('aria-label') ?? '').startsWith('Use '))`,
    WAIT_MS,
    'the video generation input',
  )
  await clickLabelPrefix(driver, 'Use ', 0)
  await checkEnabled(driver, 'video-tool', TOOL_BUTTON)
}

export const widths = [1440]

export const globs = [
  'src/features/generator/options/**',
  'src/features/generator/panel/**',
  'src/features/generator/generate/**',
  'src/features/image-generator/**',
  'src/ui/Button.tsx',
  'src/ui/accent-button.ts',
  'src/app/globals.css',
]

export const controlAccentCases = [
  {
    name: 'status/control-accent',
    run: accentCase,
  },
]
