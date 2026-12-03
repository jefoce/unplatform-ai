import sharp from 'sharp'

import { gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

const WAIT_MS = 15_000
const ACCENT = 'rgb(168, 255, 62)'

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function generateReadExpression(panelSelector) {
  return `(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    const button = bar?.querySelector('[data-landmark="generate-action"] button') ?? null
    const panel = bar?.querySelector(${JSON.stringify(panelSelector)}) ?? null
    const frame = bar?.querySelector('[data-liquid-generate]') ?? null
    const shape = frame?.querySelector('[data-liquid-shape]') ?? null
    const fill = frame?.querySelector('.liquid-fill') ?? null
    const chip = bar?.querySelector('[data-image-controls] button') ?? null
    const gradientStop = frame?.querySelector('#liquid-fill-gradient stop:last-child') ?? null
    const surfaceStop = frame?.querySelector('#liquid-fill-gradient stop:first-child') ?? null
    const blend = frame?.querySelector('[data-liquid-blend]') ?? null
    if (button === null || panel === null || frame === null || shape === null || fill === null) {
      return null
    }
    const blendStyle = blend === null ? null : getComputedStyle(blend)
    const body = bar?.querySelector('[data-landmark="prompt-bar-body"]') ?? null
    const bodyStyle = body === null ? null : getComputedStyle(body)
    const surface = bar?.querySelector('[data-landmark="prompt-bar-surface"]') ?? null
    const surfaceBox = surface === null ? null : surface.getBoundingClientRect()
    const surfaceStyle = surface === null ? null : getComputedStyle(surface)
    const rim = shape.querySelector('.liquid-rim')
    const probe = document.createElement('div')
    probe.className = 'glass-control'
    document.body.appendChild(probe)
    const probeStyle = getComputedStyle(probe)
    const glassStyle = {
      background: probeStyle.backgroundColor,
      backdrop: probeStyle.backdropFilter,
    }
    probe.remove()
    const box = button.getBoundingClientRect()
    const panelBox = panel.getBoundingClientRect()
    const shapeBox = shape.getBoundingClientRect()
    const chipBox = chip?.getBoundingClientRect() ?? null
    const path = shape.querySelector('.liquid-fill')?.getAttribute('d') ?? ''
    const panelStyle = getComputedStyle(panel)
    return {
      dpr: window.devicePixelRatio,
      height: box.height,
      width: box.width,
      left: box.left,
      right: box.right,
      bottom: box.bottom,
      top: box.top,
      panelLeft: panelBox.left,
      panelRight: panelBox.right,
      panelTop: panelBox.top,
      panelBottom: panelBox.bottom,
      panelWidth: panelBox.width,
      panelRadius: Number.parseFloat(panelStyle.borderTopLeftRadius),
      panelBottomRadius: Number.parseFloat(panelStyle.borderBottomLeftRadius),
      panelShadow: panelStyle.boxShadow,
      surfaceLeft: surfaceBox === null ? null : surfaceBox.left,
      surfaceTop: surfaceBox === null ? null : surfaceBox.top,
      surfaceRadius:
        surfaceStyle === null ? null : Number.parseFloat(surfaceStyle.borderTopLeftRadius),
      rimStroke: rim === null ? null : getComputedStyle(rim).stroke,
      panelAnimation: panelStyle.animationName,
      glowTransition: getComputedStyle(button, '::before').transitionProperty,
      bodyBackground: bodyStyle === null ? null : bodyStyle.backgroundColor,
      bodyBackdrop: bodyStyle === null ? null : bodyStyle.backdropFilter,
      glassBackground: glassStyle.background,
      glassBackdrop: glassStyle.backdrop,
      shapeTop: shapeBox.top,
      shapeLeft: shapeBox.left,
      shapeRight: shapeBox.right,
      shapeBottom: shapeBox.bottom,
      shapeWidth: shapeBox.width,
      shapeHeight: shapeBox.height,
      chipBottom: chipBox === null ? null : chipBox.bottom,
      chipHeight: chipBox === null ? null : chipBox.height,
      chipLeft: chipBox === null ? null : chipBox.left,
      chipRight: chipBox === null ? null : chipBox.right,
      chipTop: chipBox === null ? null : chipBox.top,
      hasCurve: path.includes('Q'),
      radius: shape.dataset.liquidRadius ?? null,
      fill: getComputedStyle(fill).fill,
      gradientStop: gradientStop === null ? null : getComputedStyle(gradientStop).stopColor,
      surfaceStop: surfaceStop === null ? null : getComputedStyle(surfaceStop).stopColor,
      liquidTone: (() => {
        if (frame === null) return null
        const tone = document.createElement('span')
        tone.style.color = getComputedStyle(frame).getPropertyValue('--liquid-tone')
        document.body.appendChild(tone)
        const color = getComputedStyle(tone).color
        tone.remove()
        return color
      })(),
      blendBackground: blendStyle === null ? null : blendStyle.backgroundImage,
      blendMask: blendStyle === null ? null : blendStyle.maskImage,
      blendAnimation: blendStyle === null ? null : blendStyle.animationName,
      blendDuration: blendStyle === null ? null : blendStyle.animationDuration,
      blendOpacity: blendStyle === null ? null : blendStyle.opacity,
      buttonClassName: button.className,
      disabled: button.disabled,
    }
  })()`
}

function pixelBox(box, dpr) {
  return {
    left: Math.max(0, Math.round(box.left * dpr)),
    top: Math.max(0, Math.round(box.top * dpr)),
    width: Math.max(1, Math.round(box.width * dpr)),
    height: Math.max(1, Math.round(box.height * dpr)),
  }
}

function medianColor(data, channels) {
  const median = (offset) => {
    const values = []
    for (let index = 0; index < data.length; index += channels) {
      values.push(data[index + offset])
    }
    values.sort((left, right) => left - right)
    return values[Math.floor(values.length / 2)]
  }

  return { r: median(0), g: median(1), b: median(2) }
}

/**
 * Bright pixels above the field interior along one vertical scan through the bottom edge.
 * A doubled rim raises two pixels above the interior.
 */
async function bottomEdgeRims(file, view) {
  const meta = await sharp(file).metadata()
  const dpr = view.dpr
  const left = Math.max(0, Math.round((view.panelLeft + 12) * dpr))
  const top = Math.max(0, Math.round((view.panelBottom - 4) * dpr))
  const height = Math.min(Math.round(9 * dpr), meta.height - top)
  const { data, info } = await sharp(file)
    .extract({ left, top, width: 1, height })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const values = []

  for (let index = 0; index < info.height; index += 1) {
    const offset = index * info.channels
    values.push((data[offset] + data[offset + 1] + data[offset + 2]) / 3)
  }

  const inside = (values[0] + values[1] + values[2]) / 3

  return values.filter((value) => {
    return value >= inside + 6
  }).length
}

async function sampleColor(file, meta, box, dpr) {
  const region = pixelBox(box, dpr)
  const width = Math.min(region.width, meta.width - region.left)
  const height = Math.min(region.height, meta.height - region.top)
  const { data, info } = await sharp(file)
    .extract({ left: region.left, top: region.top, width, height })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return medianColor(data, info.channels)
}

function fillBox(left, top, right, bottom) {
  const width = right - left
  const height = bottom - top
  return {
    left: right - Math.max(6, width * 0.16),
    top: top + height * 0.45,
    width: Math.max(4, width * 0.1),
    height: Math.max(2, height * 0.1),
  }
}

function rimBox(left, top, right) {
  const width = right - left
  return {
    left: left + width * 0.4,
    top: top + 1,
    width: Math.max(4, width * 0.1),
    height: 1,
  }
}

function parseColor(text) {
  const match = text.match(/rgba?\(([^)]+)\)/)

  if (match === null) return null

  const parts = match[1].split(',').map(Number)

  return { r: parts[0], g: parts[1], b: parts[2] }
}

function strokeAlpha(text) {
  if (typeof text !== 'string') return 0

  const match = text.match(/rgba?\(([^)]+)\)/)

  if (match === null) return 0

  const parts = match[1].split(',').map(Number)

  return parts.length >= 4 ? parts[3] : 1
}

/**
 * Field corner radius that matches the outer surface radius minus the total inset.
 */
function assertConcentric(view, label) {
  const inset = view.panelLeft - view.surfaceLeft
  const expected = view.surfaceRadius - inset

  assert(inset > 0, `${label} has no inset between surface and field, ${String(inset)}`)
  assert(
    Math.abs(view.panelRadius - expected) <= 0.5,
    `${label} top-left radius ${String(view.panelRadius)} is not ${String(expected)}`,
  )
  assert(
    Math.abs(view.panelBottomRadius - expected) <= 0.5,
    `${label} bottom-left radius ${String(view.panelBottomRadius)} is not ${String(expected)}`,
  )
}

/**
 * True when the channels stay close, so the tone reads as a neutral.
 */
function isNeutral(color, tolerance) {
  if (color === null) return false

  return Math.max(color.r, color.g, color.b) - Math.min(color.r, color.g, color.b) <= tolerance
}

function isNotGreen(color) {
  if (color === null) return false

  return color.g - Math.max(color.r, color.b) <= 6
}

function channelDiff(left, right) {
  return Math.max(
    Math.abs(left.r - right.r),
    Math.abs(left.g - right.g),
    Math.abs(left.b - right.b),
  )
}

async function readFieldGlass(file, view) {
  const meta = await sharp(file).metadata()
  const dpr = view.dpr
  const fieldFill = fillBox(view.panelLeft, view.panelTop, view.panelRight, view.panelBottom)
  const chipFill = fillBox(view.chipLeft, view.chipTop, view.chipRight, view.chipBottom)
  const fieldRim = rimBox(view.panelLeft, view.panelTop, view.panelRight)
  const chipRim = rimBox(view.chipLeft, view.chipTop, view.chipRight)
  const [fieldFillColor, chipFillColor, fieldRimColor, chipRimColor] = await Promise.all([
    sampleColor(file, meta, fieldFill, dpr),
    sampleColor(file, meta, chipFill, dpr),
    sampleColor(file, meta, fieldRim, dpr),
    sampleColor(file, meta, chipRim, dpr),
  ])

  return {
    fieldFill: fieldFillColor,
    chipFill: chipFillColor,
    fieldRim: fieldRimColor,
    chipRim: chipRimColor,
    fillDiff: channelDiff(fieldFillColor, chipFillColor),
    rimDiff: channelDiff(fieldRimColor, chipRimColor),
  }
}

async function flattenBackdrop(driver) {
  await driver.evaluate(`(() => {
    const surfaces = document.querySelectorAll(
      '[data-landmark="prompt-bar-surface"], [data-landmark="prompt-bar-body"]',
    )
    for (const surface of surfaces) surface.style.backgroundImage = 'none'
  })()`)
}

async function readGenerate(driver, panelSelector = '[data-image-prompt-input]') {
  return driver.evaluate(generateReadExpression(panelSelector))
}

async function liquid(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-landmark="generate-action"]')`,
    WAIT_MS,
    'the generate button',
  )

  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled generate button',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-fill[d]')`,
    WAIT_MS,
    'the liquid shape',
  )

  const enabled = await readGenerate(driver)

  assert(enabled !== null, 'the generate button is missing')
  assert(enabled.height >= 49 && enabled.height <= 51, `generate height ${enabled.height}`)
  assert(
    Math.abs(enabled.right - enabled.panelRight) <= 0.5,
    'generate right edge is off the panel',
  )
  assert(
    enabled.panelBottom - enabled.top >= 6,
    `the generate button does not rise into the field, overlap ${enabled.panelBottom - enabled.top}`,
  )
  assert(
    Math.abs(enabled.shapeTop - enabled.panelTop) <= 1.5,
    `the shape does not start at the panel top, ${enabled.shapeTop} vs ${enabled.panelTop}`,
  )
  assert(
    Math.abs(enabled.shapeWidth - enabled.panelWidth) <= 1.5,
    `the shape is not the panel width, ${enabled.shapeWidth} vs ${enabled.panelWidth}`,
  )
  assert(
    Math.abs(enabled.shapeBottom - enabled.bottom) <= 1,
    `the shape does not reach the button bottom, ${enabled.shapeBottom} vs ${enabled.bottom}`,
  )
  assert(
    enabled.chipBottom !== null &&
      enabled.bottom <= enabled.chipBottom + 0.5 &&
      enabled.chipBottom - enabled.bottom <= 8,
    `generate is off the chip bottom, ${String(enabled.bottom)} vs ${String(enabled.chipBottom)}`,
  )
  assert(
    enabled.chipHeight !== null && enabled.shapeHeight - enabled.chipHeight >= 8,
    `the shape is not taller than a chip, ${enabled.shapeHeight} vs ${enabled.chipHeight}`,
  )
  assert(enabled.hasCurve, 'the liquid shape has no concave fillet')
  assert(
    enabled.radius !== null && Number(enabled.radius) > 0,
    `the outer corner radius is ${String(enabled.radius)}`,
  )
  assertConcentric(enabled, 'the enabled field')
  assert(
    strokeAlpha(enabled.rimStroke) >= 0.09,
    `the enabled rim alpha is ${String(strokeAlpha(enabled.rimStroke))}`,
  )
  assert(enabled.fill.includes('gradient'), `enabled fill is ${enabled.fill}`)
  assert(
    enabled.liquidTone !== null && isNeutral(parseColor(enabled.liquidTone), 12),
    `the liquid tone is not neutral, ${String(enabled.liquidTone)}`,
  )
  assert(
    enabled.blendBackground !== null &&
      !enabled.blendBackground.includes(ACCENT) &&
      enabled.blendBackground.includes(String(enabled.liquidTone)),
    `the enabled blend is not neutral, ${String(enabled.blendBackground)}`,
  )
  assert(
    enabled.buttonClassName.includes('accent-surface'),
    'the generate button has no accent glow',
  )
  assert(
    enabled.surfaceStop !== null && enabled.surfaceStop === 'rgba(0, 0, 0, 0)',
    `the shape still paints a grey field, surface ${String(enabled.surfaceStop)}`,
  )
  await flattenBackdrop(driver)
  const enabledShot = await driver.captureScreenshot('liquid-enabled-glass')
  const enabledGlass = await readFieldGlass(enabledShot, enabled)

  assert(
    enabledGlass.fillDiff <= 2,
    `the field fill ${JSON.stringify(enabledGlass.fieldFill)} is ${String(enabledGlass.fillDiff)} levels off the chip fill ${JSON.stringify(enabledGlass.chipFill)}`,
  )
  assert(
    enabledGlass.rimDiff <= 3,
    `the field rim ${JSON.stringify(enabledGlass.fieldRim)} is ${String(enabledGlass.rimDiff)} levels off the chip rim ${JSON.stringify(enabledGlass.chipRim)}`,
  )
  assert(
    isNotGreen(enabledGlass.fieldFill) &&
      (enabled.bodyBackground === null || isNotGreen(parseColor(enabled.bodyBackground))),
    `the field paints green, ${JSON.stringify(enabledGlass.fieldFill)}`,
  )
  assert(
    enabled.blendBackground !== null && enabled.blendBackground.includes('conic-gradient'),
    `the bottom blend is ${String(enabled.blendBackground)}`,
  )
  assert(
    enabled.blendMask !== null &&
      enabled.blendMask.includes('radial-gradient') &&
      enabled.blendMask.includes('100% 100%'),
    `the bottom blend mask is ${String(enabled.blendMask)}`,
  )
  assert(
    enabled.blendAnimation === 'none',
    `the bottom blend runs ${String(enabled.blendAnimation)}`,
  )
  assert(
    enabled.panelAnimation === 'none',
    `the prompt field animates ${String(enabled.panelAnimation)}`,
  )
  assert(
    enabled.glowTransition.includes('opacity'),
    `the generate glow transition is ${String(enabled.glowTransition)}`,
  )

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })

  const reduced = await readGenerate(driver)

  assert(
    reduced !== null && reduced.buttonClassName.includes('accent-surface'),
    'reduced motion drops the button glow',
  )

  await driver.send('Emulation.setEmulatedMedia', { features: [] })

  await driver.captureScreenshot('liquid-enabled')
}

async function liquidDisabled(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === true`,
    WAIT_MS,
    'the disabled generate button',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-fill[d]')`,
    WAIT_MS,
    'the disabled liquid shape',
  )

  const disabled = await readGenerate(driver)

  assert(disabled !== null, 'the disabled generate button is missing')
  assert(!disabled.buttonClassName.includes('accent-surface'), 'disabled generate still glows')
  assert(
    disabled.buttonClassName.includes('bg-accent-disabled'),
    'disabled generate has no solid fill',
  )
  assert(disabled.hasCurve, 'the disabled liquid shape has no fillet')
  assert(disabled.disabled, 'generate is not disabled without a provider')
  assertConcentric(disabled, 'the disabled field')
  assert(
    strokeAlpha(disabled.rimStroke) >= 0.09,
    `the disabled rim alpha is ${String(strokeAlpha(disabled.rimStroke))}`,
  )
  assert(
    disabled.blendBackground === null || !disabled.blendBackground.includes(ACCENT),
    `disabled blend is still accent ${String(disabled.blendBackground)}`,
  )
  assert(
    disabled.blendOpacity !== null && Number(disabled.blendOpacity) >= 0.55,
    `disabled blend opacity ${String(disabled.blendOpacity)}`,
  )

  const disabledShot = await driver.captureScreenshot('liquid-disabled')
  const disabledRims = await bottomEdgeRims(disabledShot, disabled)

  assert(disabledRims === 1, `the disabled field bottom edge has ${String(disabledRims)} rims`)
}

async function enterToolMode(driver, tool) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await driver.click(`[data-tool-picker-row="${tool}"]`)
}

async function liquidTool(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-landmark="generate-action"]')`,
    WAIT_MS,
    'the generate button',
  )

  await enterToolMode(driver, 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image tool bar',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-fill[d]')`,
    WAIT_MS,
    'the tool liquid shape',
  )

  const tool = await readGenerate(driver, '[data-tool-bar-input]')

  assert(tool !== null, 'the tool generate button is missing')
  assert(tool.height >= 49 && tool.height <= 51, `tool generate height ${tool.height}`)
  assert(Math.abs(tool.right - tool.panelRight) <= 0.5, 'tool generate right edge is off the slot')
  assert(
    Math.abs(tool.shapeTop - tool.panelTop) <= 1.5,
    `the tool shape does not start at the slot top, ${tool.shapeTop} vs ${tool.panelTop}`,
  )
  assert(
    Math.abs(tool.shapeWidth - tool.panelWidth) <= 1.5,
    `the tool shape is not the slot width, ${tool.shapeWidth} vs ${tool.panelWidth}`,
  )
  assert(
    Math.abs(tool.shapeBottom - tool.bottom) <= 1,
    `the tool shape does not reach the button bottom, ${tool.shapeBottom} vs ${tool.bottom}`,
  )
  assert(
    tool.panelBottom - tool.top >= 4,
    `the tool button does not rise into the slot, overlap ${tool.panelBottom - tool.top}`,
  )
  assert(tool.hasCurve, 'the tool liquid shape has no concave fillet')

  await flattenBackdrop(driver)
  const toolShot = await driver.captureScreenshot('liquid-tool-glass')
  const toolGlass = await readFieldGlass(toolShot, tool)

  assert(
    toolGlass.fillDiff <= 2,
    `the slot fill ${JSON.stringify(toolGlass.fieldFill)} is ${String(toolGlass.fillDiff)} levels off the chip fill ${JSON.stringify(toolGlass.chipFill)}`,
  )
  assert(
    toolGlass.rimDiff <= 3,
    `the slot rim ${JSON.stringify(toolGlass.fieldRim)} is ${String(toolGlass.rimDiff)} levels off the chip rim ${JSON.stringify(toolGlass.chipRim)}`,
  )

  await driver.captureScreenshot('liquid-tool')
}

export const widths = [1440]

export const globs = ['src/features/image-generator/**']

export const liquidGenerateCases = [
  { name: 'liquid/enabled', run: liquid, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/disabled', run: liquidDisabled },
  { name: 'liquid/tool-mode', run: liquidTool, serverEnv: { OPENROUTER_MOCK: '1' } },
]
