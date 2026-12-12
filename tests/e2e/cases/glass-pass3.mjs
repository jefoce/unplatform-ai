import { clickLabelPrefix, gotoTab, openApp, setPrompt, setView, tileClick } from '../lib/dom.mjs'
import { appliedGlassLevel, glassLevelsForOs, readIsLinux } from '../lib/glass-platform.mjs'
import { innerRadius } from '../lib/radius.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const GLASS_STORE = STORAGE_KEYS.glassLevel
const WAIT_MS = 15_000
const RADIUS_TOLERANCE = 0.5
const FIELD_STEP_LIMIT = 16
const CHANNEL_STEP_LIMIT = 6

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function probeExpression(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (el === null) return null
    const parse = (value) => {
      const match = value.match(/rgba?\\(([^)]+)\\)/)
      if (match === null) return [0, 0, 0, 0]
      const parts = match[1].split(',').map(Number)
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1]
    }
    const style = getComputedStyle(el)
    const self = parse(style.backgroundColor)
    const layers = []
    let node = el
    while (node !== null) {
      const layer = parse(getComputedStyle(node).backgroundColor)
      if (layer[3] > 0) layers.push(layer)
      if (layer[3] >= 1) break
      node = node.parentElement
    }
    const backdrop = el.querySelector('[data-liquid-backdrop]')
    if (backdrop !== null) {
      const layer = parse(getComputedStyle(backdrop).backgroundColor)
      const insertAt = self[3] > 0 ? 1 : 0
      if (layer[3] > 0) layers.splice(insertAt, 0, layer)
    }
    let painted = [0, 0, 0]
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const [red, green, blue, alpha] = layers[index]
      painted = [
        red * alpha + painted[0] * (1 - alpha),
        green * alpha + painted[1] * (1 - alpha),
        blue * alpha + painted[2] * (1 - alpha),
      ]
    }
    return {
      self,
      painted: painted.map((value) => Math.round(value)),
      radius: Number.parseFloat(style.borderTopLeftRadius),
      pad: Number.parseFloat(style.paddingLeft),
    }
  })()`
}

function average(painted) {
  return (painted[0] + painted[1] + painted[2]) / 3
}

/**
 * True when a painted neutral keeps the 0.6.0 cool scale tint.
 */
function isScaleTint(painted) {
  const [red, green, blue] = painted

  return (
    red < green &&
    green < blue &&
    green - red <= CHANNEL_STEP_LIMIT &&
    blue - green <= CHANNEL_STEP_LIMIT
  )
}

async function waitGlassLevel(driver, level) {
  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(level)}`,
    WAIT_MS,
    `data-glass ${level}`,
  )
}

async function setStoredGlass(driver, level, isLinux) {
  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(GLASS_STORE)}, JSON.stringify({ state: { level: ${JSON.stringify(level)} }, version: 0 }))`,
  )
  await driver.reload()
  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after setting glass',
  )
  await waitGlassLevel(driver, appliedGlassLevel(level, isLinux))
}

async function readProbe(driver, selector) {
  const value = await driver.evaluate(probeExpression(selector))

  if (value === null) {
    throw new Error(`Missing element for ${selector}`)
  }

  return value
}

async function openReferencesTab(driver) {
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    WAIT_MS,
    'the references tab',
  )
}

async function openFramesTab(driver) {
  await gotoTab(driver, 'Video')
  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Start frame"]')`,
    WAIT_MS,
    'the frames tab',
  )
}

async function openImageBar(driver) {
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="prompt-bar-body"]')`,
    WAIT_MS,
    'the image prompt bar',
  )
}

function assertFill(name, fill, panel) {
  assert(
    isScaleTint(fill.painted),
    `${name} fill ${JSON.stringify(fill.painted)} is off the scale tint`,
  )

  const step = average(fill.painted) - average(panel.painted)

  assert(
    step >= 0,
    `${name} fill ${JSON.stringify(fill.painted)} is darker than its panel ${JSON.stringify(panel.painted)}`,
  )
  assert(
    step <= FIELD_STEP_LIMIT,
    `${name} fill ${JSON.stringify(fill.painted)} is too far above its panel ${JSON.stringify(panel.painted)}`,
  )
}

async function samplePalette(driver, level, isLinux) {
  await setStoredGlass(driver, level, isLinux)

  await openReferencesTab(driver)
  const aside = await readProbe(driver, 'main[data-landmark="studio-main"]:not([hidden]) aside')
  const promptField = await readProbe(driver, '[data-prompt-card]')
  const references = await readProbe(driver, '[data-references-box] > *')

  await openFramesTab(driver)
  const framesBox = await readProbe(driver, '[data-frame-slots]')
  const frameTile = await readProbe(driver, '[data-frame-slot-trigger] > div')

  await openImageBar(driver)
  const body = await readProbe(driver, '[data-landmark="prompt-bar-body"]')
  const input = await readProbe(driver, '[data-image-prompt-input]')
  const chip = await readProbe(driver, '[data-image-controls] button[aria-label^="Aspect"]')

  assertFill(`${level} prompt field`, promptField, aside)
  assertFill(`${level} references box`, references, aside)
  assertFill(`${level} frames tile`, frameTile, framesBox)
  assertFill(`${level} image input`, input, body)
  assertFill(`${level} chip`, chip, body)

  console.log(
    `# palette ${level} ${JSON.stringify({
      aside: aside.painted,
      framesBox: framesBox.painted,
      body: body.painted,
      promptField: promptField.painted,
      references: references.painted,
      frameTile: frameTile.painted,
      input: input.painted,
      chip: chip.painted,
    })}`,
  )
}

async function paletteCase(context) {
  const { driver } = context

  await openApp(context)

  const isLinux = await readIsLinux(driver)

  if (isLinux) {
    // Linux drops Full, so the palette checks the Light and Off solids only.
    console.log('# palette checks Light and Off solids on Linux')
  }

  for (const level of glassLevelsForOs(isLinux)) {
    await samplePalette(driver, level, isLinux)
  }
}

function assertRadius(name, actual, expected) {
  assert(
    Math.abs(actual - expected) <= RADIUS_TOLERANCE,
    `${name} radius ${String(actual)} != ${String(expected)}`,
  )
}

async function readControlRadius(driver) {
  return driver.evaluate(`(() => {
    const probe = document.createElement('div')
    probe.style.borderTopLeftRadius = 'var(--radius-control)'
    document.body.appendChild(probe)
    const value = Number.parseFloat(getComputedStyle(probe).borderTopLeftRadius)
    probe.remove()
    return value
  })()`)
}

async function radiusCase(context) {
  const { driver } = context
  const control = await readControlRadius(driver)

  await context.fixture('savedImage')
  await openApp(context)

  const isLinux = await readIsLinux(driver)

  await setStoredGlass(driver, 'full', isLinux)

  await openFramesTab(driver)
  const aside = await readProbe(driver, 'main[data-landmark="studio-main"]:not([hidden]) aside')
  const framesBox = await readProbe(driver, '[data-frame-slots]')
  const frameTile = await readProbe(driver, '[data-frame-slot-trigger] > div')
  const promptCard = await readProbe(driver, '[data-prompt-card]')

  const references = await (async () => {
    await openReferencesTab(driver)
    return readProbe(driver, '[data-references-box] > *')
  })()

  await openImageBar(driver)
  const surface = await readProbe(driver, '[data-landmark="prompt-bar-surface"]')
  const body = await readProbe(driver, '[data-landmark="prompt-bar-body"]')
  const input = await readProbe(driver, '[data-image-prompt-input]')
  const chip = await readProbe(driver, '[data-image-controls] button[aria-label^="Aspect"]')

  assertRadius(
    'generator panel to frames box',
    framesBox.radius,
    innerRadius(aside.radius, 8, control),
  )
  assertRadius(
    'frames box to frame tile',
    frameTile.radius,
    innerRadius(framesBox.radius, framesBox.pad, control),
  )
  assertRadius(
    'generator panel to prompt card',
    promptCard.radius,
    innerRadius(aside.radius, 8, control),
  )
  assertRadius(
    'generator panel to references box',
    references.radius,
    innerRadius(aside.radius, 8, control),
  )
  assertRadius(
    'prompt surface to body',
    body.radius,
    innerRadius(surface.radius, surface.pad, control),
  )
  assertRadius('body to chip', chip.radius, innerRadius(body.radius, body.pad, control))
  // The prompt field is concentric with the bar surface, so its liquid rim matches the bar.
  assertRadius('body to prompt input', input.radius, body.radius - body.pad)

  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="history-tile"]')`,
    WAIT_MS,
    'the history tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')

  const dialog = await readProbe(driver, '[role="dialog"]')
  const stage = await readProbe(driver, '[role="dialog"] [data-media-stage]')
  const details = await readProbe(driver, '[role="dialog"] div.bg-page-2')

  console.log(
    `# radius ${JSON.stringify({
      control,
      aside: aside.radius,
      framesBox: framesBox.radius,
      frameTile: frameTile.radius,
      promptCard: promptCard.radius,
      references: references.radius,
      surface: surface.radius,
      body: body.radius,
      input: input.radius,
      chip: chip.radius,
      dialog: dialog.radius,
      stage: stage.radius,
      details: details.radius,
    })}`,
  )
  assertRadius('viewer to stage', stage.radius, innerRadius(dialog.radius, 12, control))
  assertRadius('viewer to details panel', details.radius, innerRadius(dialog.radius, 12, control))
}

async function shot(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
}

async function openModelPicker(driver) {
  await driver.click('#generator-panel [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the model picker',
  )
}

async function closeOverlay(driver) {
  await driver.send('Input.dispatchKeyEvent', {
    key: 'Escape',
    code: 'Escape',
    type: 'keyDown',
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  })
  await driver.send('Input.dispatchKeyEvent', {
    key: 'Escape',
    code: 'Escape',
    type: 'keyUp',
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  })
}

async function shotsCase(context, phase) {
  const { driver } = context

  await context.fixture('savedImage')
  await context.fixture('savedVideo')
  await openApp(context)

  await openFramesTab(driver)
  await shot(driver, `radius-${phase}-video-frames`)

  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    WAIT_MS,
    'the references tab',
  )
  await setPrompt(driver, 'A slow dolly through a neon alley')
  await shot(driver, `radius-${phase}-video-references`)

  await openModelPicker(driver)
  await shot(driver, `radius-${phase}-model-picker`)
  await closeOverlay(driver)
  await driver.waitFor(
    `!window.__e2e.exists('[data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the model picker to close',
  )

  await openImageBar(driver)
  await shot(driver, `radius-${phase}-image-bar`)

  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="history-tile"]')`,
    WAIT_MS,
    'the history tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await shot(driver, `radius-${phase}-viewer`)
  await driver.clickLabel('Close')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')

  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the settings dialog')
  await shot(driver, `radius-${phase}-settings`)
}

export const widths = [1440]

export const globs = ['src/app/globals.css', 'src/ui/**', 'src/features/**']

export const glassPass3Cases = [
  { name: 'glass/palette-neutral', run: paletteCase },
  { name: 'glass/concentric', run: radiusCase },
  {
    name: 'shots/radius-before',
    run: (context) => {
      return shotsCase(context, 'before')
    },
  },
  {
    name: 'shots/radius-after',
    run: (context) => {
      return shotsCase(context, 'after')
    },
  },
]
