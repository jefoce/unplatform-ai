import { gotoTab, openApp, pickerTab, waitPicker } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const SLOT_HEIGHT = 88

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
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

function readSlot(elementExpression) {
  return `(() => {
    const slot = ${elementExpression}
    if (slot === null || slot === undefined) return null
    const thumb = slot.querySelector('[data-tool-bar-input-thumb]')
    const box = slot.getBoundingClientRect()
    const thumbBox = thumb === null ? null : thumb.getBoundingClientRect()
    return {
      height: box.height,
      top: box.top,
      bottom: box.bottom,
      thumbHeight: thumbBox === null ? null : thumbBox.height,
      thumbTop: thumbBox === null ? null : thumbBox.top,
      thumbBottom: thumbBox === null ? null : thumbBox.bottom,
    }
  })()`
}

const IMAGE_SLOT = `document.querySelector('[data-image-prompt-bar] [data-tool-bar-input]')`
const VIDEO_SLOT = `document.querySelector('[data-video-tool-mode] [data-tool-bar-input]')`

async function waitLabel(driver, label) {
  await driver.waitFor(
    `window.__e2e.all('[aria-label]').some((node) => node.getAttribute('aria-label') === ${JSON.stringify(label)})`,
    WAIT_MS,
    `the ${label} picker item`,
  )
}

async function enterTool(driver, panel, tool) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

function assertSlot(label, empty, filled) {
  if (empty === null || filled === null) {
    throw new Error(`Missing ${label} slot`)
  }

  assert(
    Math.abs(empty.height - SLOT_HEIGHT) <= 1,
    `the ${label} empty slot is ${String(empty.height)} px, expected ${String(SLOT_HEIGHT)}`,
  )
  assert(
    Math.abs(empty.height - filled.height) <= 1,
    `the ${label} filled slot is ${String(filled.height)} px, the empty slot is ${String(empty.height)}`,
  )
  assert(
    filled.thumbHeight !== null && filled.thumbHeight < filled.height,
    `the ${label} thumbnail is ${String(filled.thumbHeight)} px in a ${String(filled.height)} px slot`,
  )

  const slotCenter = (filled.top + filled.bottom) / 2
  const thumbCenter = ((filled.thumbTop ?? 0) + (filled.thumbBottom ?? 0)) / 2

  assert(
    Math.abs(slotCenter - thumbCenter) <= 1,
    `the ${label} thumbnail center is ${String(thumbCenter)} px, the slot center is ${String(slotCenter)}`,
  )
}

const PICKER_TABS = ['Uploads', 'Generations', 'Image generations', 'Video generations', 'Liked']

async function pickerTabLabels(driver) {
  return driver.evaluate(`window.__e2e
    .all('button[aria-pressed]')
    .filter((node) => node.getClientRects().length > 0)
    .map((node) => node.innerText.trim())
    .filter((label) => ${JSON.stringify(PICKER_TABS)}.includes(label))`)
}

async function assertPickerTab(driver, label, absent) {
  const labels = await pickerTabLabels(driver)

  assert(labels.includes(label), `the picker has no ${label} tab: ${labels.join(', ')}`)
  assert(!labels.includes(absent), `the picker still offers ${absent}: ${labels.join(', ')}`)
}

async function pickRecord(driver, slotSelector, tab, absent, title) {
  await clickVisible(driver, slotSelector)
  await waitPicker(driver)
  await assertPickerTab(driver, tab, absent)
  await pickerTab(driver, tab)
  await waitLabel(driver, `Use ${title} generation`)
  await driver.clickLabel(`Use ${title} generation`)
  await driver.waitFor(
    `window.__e2e.all(${JSON.stringify(slotSelector)}).some((node) => node.querySelector('[data-tool-bar-input-thumb]') !== null)`,
    WAIT_MS,
    'the filled slot thumbnail',
  )
}

async function imageCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e slot height image ${String(Date.now())}`)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar]')`,
    WAIT_MS,
    'the image prompt bar',
  )
  await enterTool(driver, '[data-image-prompt-bar]', 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool mode',
  )

  const empty = await driver.evaluate(readSlot(IMAGE_SLOT))

  await pickRecord(
    driver,
    '[data-image-prompt-bar] [data-tool-bar-input]',
    'Generations',
    'Video generations',
    record.preset.title,
  )

  const filled = await driver.evaluate(readSlot(IMAGE_SLOT))

  assertSlot('image', empty, filled)
  await driver.captureScreenshot('pass12-selected-image')

  return record
}

async function videoCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e slot height video ${String(Date.now())}`, {
    resolution: '480p',
  })

  // Reload so the picker feed includes the video seeded after the first load.
  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel]')`,
    WAIT_MS,
    'the generator panel',
  )
  await enterTool(driver, '[data-generator-panel]', 'smooth_motion')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool mode',
  )

  const empty = await driver.evaluate(readSlot(VIDEO_SLOT))

  await pickRecord(
    driver,
    '[data-video-tool-mode] [data-tool-bar-input]',
    'Video generations',
    'Generations',
    record.preset.title,
  )

  const filled = await driver.evaluate(readSlot(VIDEO_SLOT))
  assertSlot('video', empty, filled)
  await driver.captureScreenshot('pass12-selected-video')
}

async function slotHeightCase(context) {
  await imageCase(context)
  await videoCase(context)
}

export const widths = [1440]

export const globs = [
  'src/features/image-generator/ToolBarInput.tsx',
  'src/features/image-generator/ToolImagePromptBar.tsx',
  'src/features/generator/panel/VideoToolMode.tsx',
  'src/features/history/viewers/ToolPanel.tsx',
]

export const slotHeightCases = [
  {
    name: 'tool/slot-height',
    run: slotHeightCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
