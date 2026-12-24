import path from 'node:path'

import sharp from 'sharp'

import { gotoTab, openApp, pickerTab, setPrompt, waitPicker } from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'

const WAIT_MS = 15_000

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
    if (button === null || panel === null || frame === null || shape === null || fill === null) {
      return null
    }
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
    const buttonStyle = getComputedStyle(button)
    const spinner = button.querySelector('[role="status"]')
    const resolveColor = (value) => {
      const canvas = document.createElement('canvas')
      canvas.width = 1
      canvas.height = 1
      const context = canvas.getContext('2d')
      if (context === null) return value
      context.fillStyle = value
      context.fillRect(0, 0, 1, 1)
      const data = context.getImageData(0, 0, 1, 1).data
      return \`rgba(\${data[0]}, \${data[1]}, \${data[2]}, \${data[3] / 255})\`
    }
    const inset = shape.dataset.liquidInset
    // Distance from the rim line to the rounded box it follows, over each outer corner.
    const cornerGaps = () => {
      const buttonCornerRadius = Number.parseFloat(buttonStyle.borderTopLeftRadius)
      const panelCornerRadius = Number.parseFloat(panelStyle.borderTopLeftRadius)
      const corners = {
        buttonBottomLeft: [box.left, box.bottom, 1, -1, buttonCornerRadius],
        buttonBottomRight: [box.right, box.bottom, -1, -1, buttonCornerRadius],
        fieldTopLeft: [panelBox.left, panelBox.top, 1, 1, panelCornerRadius],
        fieldTopRight: [panelBox.right, panelBox.top, -1, 1, panelCornerRadius],
        fieldBottomLeft: [panelBox.left, panelBox.bottom, 1, -1, panelCornerRadius],
      }
      const found = Object.fromEntries(Object.keys(corners).map((name) => [name, []]))
      const length = rim.getTotalLength()
      for (let at = 0; at <= length; at += 0.25) {
        const point = rim.getPointAtLength(at)
        const x = shapeBox.left + point.x
        const y = shapeBox.top + point.y
        for (const [name, [edgeX, edgeY, signX, signY, radius]] of Object.entries(corners)) {
          const dx = edgeX + signX * radius - x
          const dy = edgeY + signY * radius - y
          if (dx * signX >= 0 && dy * signY >= 0 && Math.hypot(dx, dy) < radius + 4) {
            found[name].push(Math.hypot(dx, dy) - radius)
          }
        }
      }
      return found
    }
    const panelDatasetRadius = shape.dataset.liquidPanelRadius
    const buttonDatasetRadius = shape.dataset.liquidButtonRadius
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
      panelRunsIntoButton: Number.parseFloat(panelStyle.borderBottomRightRadius) === 0,
      panelShadow: panelStyle.boxShadow,
      panelBackgroundImage: panelStyle.backgroundImage,
      panelMaskImage: panelStyle.maskImage,
      buttonRadius: Number.parseFloat(buttonStyle.borderTopLeftRadius),
      buttonBackground: resolveColor(buttonStyle.backgroundColor),
      buttonColor: resolveColor(buttonStyle.color),
      buttonOpacity: buttonStyle.opacity,
      spinnerColor: spinner === null ? null : resolveColor(getComputedStyle(spinner).borderTopColor),
      hasSpinner: spinner !== null,
      inset: inset === undefined ? null : Number(inset),
      panelDatasetRadius:
        panelDatasetRadius === undefined ? null : Number(panelDatasetRadius),
      buttonDatasetRadius:
        buttonDatasetRadius === undefined ? null : Number(buttonDatasetRadius),
      rimCount: shape.querySelectorAll('.liquid-rim').length,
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
      hasCurve: path.includes('A') && !path.includes('Q'),
      cornerGaps: cornerGaps(),
      radius: shape.dataset.liquidRadius ?? null,
      fill: getComputedStyle(fill).fill,
      gradientStop: gradientStop === null ? null : getComputedStyle(gradientStop).stopColor,
      surfaceStop: surfaceStop === null ? null : getComputedStyle(surfaceStop).stopColor,
      blendCount: frame.querySelectorAll('[data-liquid-blend]').length,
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
 * Local maxima along one vertical scan through the field bottom edge.
 * A doubled rim raises two lines on the same scan.
 */
async function bottomEdgeRims(file, view) {
  const meta = await sharp(file).metadata()
  const dpr = view.dpr
  const left = Math.max(0, Math.round((view.panelLeft + 12) * dpr))
  const top = Math.max(0, Math.round((view.panelBottom - 3) * dpr))
  const height = Math.min(Math.round(8 * dpr), meta.height - top)
  const { data, info } = await sharp(file)
    .extract({ left, top, width: 1, height })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const values = []

  for (let index = 0; index < info.height; index += 1) {
    const offset = index * info.channels
    values.push((data[offset] + data[offset + 1] + data[offset + 2]) / 3)
  }

  let count = 0

  for (let index = 1; index < values.length - 1; index += 1) {
    const value = values[index]
    const before = values[index - 1]
    const after = values[index + 1]

    if (value >= before + 3 && value >= after + 3) {
      count += 1
    }
  }

  return count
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

function colorAlpha(text) {
  return strokeAlpha(text)
}

function relativeLuminance(color) {
  const channel = (value) => {
    const scaled = value / 255
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }

  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
}

function contrastRatio(foreground, background) {
  const light = Math.max(relativeLuminance(foreground), relativeLuminance(background))
  const dark = Math.min(relativeLuminance(foreground), relativeLuminance(background))

  return (light + 0.05) / (dark + 0.05)
}

/**
 * One rim outside the field and the button, both at rim + inset.
 */
function assertRimShape(view, label) {
  const inset = view.inset

  assert(inset !== null && inset > 0, `${label} has no rim inset`)
  assert(
    Math.abs(view.shapeLeft - (view.panelLeft - inset)) <= 1,
    `${label} rim left ${view.shapeLeft} is not the field left ${view.panelLeft} minus ${inset}`,
  )
  assert(
    Math.abs(view.shapeTop - (view.panelTop - inset)) <= 1,
    `${label} rim top ${view.shapeTop} is not the field top ${view.panelTop} minus ${inset}`,
  )
  assert(
    Math.abs(view.shapeRight - (view.right + inset)) <= 1,
    `${label} rim right ${view.shapeRight} is not the button right ${view.right} plus ${inset}`,
  )
  assert(
    Math.abs(view.shapeBottom - (view.bottom + inset)) <= 1,
    `${label} rim bottom ${view.shapeBottom} is not the button bottom ${view.bottom} plus ${inset}`,
  )
  assert(
    Math.abs(view.shapeWidth - (view.panelWidth + inset * 2)) <= 1,
    `${label} rim width ${view.shapeWidth} is not the field width plus ${inset * 2}`,
  )
  assert(
    view.panelDatasetRadius !== null &&
      Math.abs(view.panelDatasetRadius - (view.panelRadius + inset)) <= 0.01,
    `${label} field radius ${String(view.panelDatasetRadius)} is not ${view.panelRadius + inset}`,
  )
  assert(
    view.buttonDatasetRadius !== null &&
      Math.abs(view.buttonDatasetRadius - (view.buttonRadius + inset)) <= 0.01,
    `${label} button radius ${String(view.buttonDatasetRadius)} is not ${view.buttonRadius + inset}`,
  )

  for (const [name, gaps] of Object.entries(view.cornerGaps)) {
    const low = Math.min(...gaps)
    const high = Math.max(...gaps)

    assert(gaps.length >= 10, `${label} rim has no ${name} corner`)
    console.log(`# rim ${label} ${name} gap ${low.toFixed(2)}-${high.toFixed(2)}`)
    // The rim sits on half pixels, so its box may be a quarter pixel off.
    assert(
      low >= inset - 0.4 && high <= inset + 0.4,
      `${label} ${name} gap runs ${low.toFixed(2)}-${high.toFixed(2)} px, not ${String(inset)}`,
    )
  }

  assert(view.panelRunsIntoButton, `${label} field rounds off behind the button`)
  assert(view.rimCount === 1, `${label} draws ${String(view.rimCount)} rims`)
}

function assertButtonSurface(view, label) {
  const foreground = parseColor(view.buttonColor)
  const background = parseColor(view.buttonBackground)

  assert(background !== null, `${label} has no button fill`)
  assert(
    colorAlpha(view.buttonBackground) === 1,
    `${label} button fill alpha is ${String(colorAlpha(view.buttonBackground))}`,
  )
  assert(Number(view.buttonOpacity) === 1, `${label} button opacity is ${view.buttonOpacity}`)
  assert(foreground !== null, `${label} has no label color`)

  const ratio = contrastRatio(foreground, background)

  assert(ratio >= 3, `${label} label contrast is ${ratio.toFixed(2)}:1`)

  if (view.hasSpinner) {
    const spinner = parseColor(view.spinnerColor)

    assert(spinner !== null, `${label} spinner has no color`)
    assert(
      channelDiff(spinner, foreground) <= 2,
      `${label} spinner ${JSON.stringify(spinner)} is not the label ${JSON.stringify(foreground)}`,
    )
  }
}

/**
 * The field bottom-right corner must sit inside the opaque rounded button.
 */
function assertCornerUnderButton(view, label) {
  const radius = view.panelRadius
  const cornerX = view.panelRight - radius * (1 - Math.SQRT1_2)
  const cornerY = view.panelBottom - radius * (1 - Math.SQRT1_2)
  const centerX = (view.left + view.right) / 2
  const centerY = (view.top + view.bottom) / 2
  const dx = Math.max(0, Math.abs(cornerX - centerX) - (view.width / 2 - view.buttonRadius))
  const dy = Math.max(0, Math.abs(cornerY - centerY) - (view.height / 2 - view.buttonRadius))

  const isUnderButton =
    cornerX > view.left && cornerX < view.right && cornerY > view.top && cornerY < view.bottom

  if (isUnderButton) {
    assert(
      dx * dx + dy * dy <= view.buttonRadius * view.buttonRadius,
      `${label} field corner ${cornerX},${cornerY} is outside the rounded button ${view.left},${view.top},${view.right},${view.bottom} r=${view.buttonRadius}`,
    )
    assert(
      colorAlpha(view.buttonBackground) === 1,
      `${label} button fill is not opaque over the field corner`,
    )
  }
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

const BACKDROP_NODES =
  '[data-landmark="prompt-bar-surface"], [data-landmark="prompt-bar-body"], [data-image-prompt-input], [data-tool-bar-input]'

async function paintBackdrop(driver, value) {
  await driver.evaluate(`(() => {
    for (const node of document.querySelectorAll(${JSON.stringify(BACKDROP_NODES)})) {
      node.style.background = ${JSON.stringify(value)}
      node.style.backgroundImage = 'none'
    }
  })()`)
}

async function clearBackdrop(driver) {
  await driver.evaluate(`(() => {
    for (const node of document.querySelectorAll(${JSON.stringify(BACKDROP_NODES)})) {
      node.style.background = ''
      node.style.backgroundImage = ''
    }
  })()`)
}

async function setDpr2(context) {
  const { driver, width, height } = context

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
  await driver.evaluate(
    'new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve) }) })',
  )
}

function patchBox(centerX, centerY, size) {
  return { left: centerX - size / 2, top: centerY - size / 2, width: size, height: size }
}

/**
 * Nine median samples on a 3 by 3 grid inside the button.
 */
async function sampleButtonGrid(file, view) {
  const meta = await sharp(file).metadata()
  const samples = []

  for (const fy of [0.2, 0.5, 0.8]) {
    for (const fx of [0.15, 0.5, 0.85]) {
      const box = patchBox(view.left + view.width * fx, view.top + view.height * fy, 4)
      samples.push(await sampleColor(file, meta, box, view.dpr))
    }
  }

  return samples
}

/**
 * Median colors along the field bottom edge where it passes behind the button.
 */
async function sampleFieldUnderButton(file, view) {
  const meta = await sharp(file).metadata()
  const samples = []

  for (const fx of [0.3, 0.5, 0.7]) {
    const box = patchBox(view.left + view.width * fx, view.panelBottom - 0.5, 3)
    samples.push(await sampleColor(file, meta, box, view.dpr))
  }

  samples.push(
    await sampleColor(
      file,
      meta,
      patchBox(view.left + view.width * 0.3, view.bottom - view.height * 0.2, 4),
      view.dpr,
    ),
  )

  return samples
}

async function hideGlassText(driver) {
  await driver.evaluate(`(() => {
    if (document.querySelector('[data-e2e-hide-glass-text]') !== null) return
    const style = document.createElement('style')
    style.dataset.e2eHideGlassText = ''
    style.textContent = ${JSON.stringify(`
      [data-image-prompt-input], [data-image-prompt-input] * { color: transparent !important; caret-color: transparent !important; }
      [data-image-controls], [data-image-controls] * { color: transparent !important; }
    `)}
    document.head.appendChild(style)
  })()`)
}

async function showGlassText(driver) {
  await driver.evaluate(`(() => {
    document.querySelector('[data-e2e-hide-glass-text]')?.remove()
  })()`)
}

/**
 * Worst horizontal luminance spread of a 10 by 3 grid inside one glass box.
 * The glass sheen is vertical, so only a stale bloom adds horizontal change.
 */
async function sampleGridEvenness(file, meta, box, dpr) {
  let worst = 0

  for (const fy of [0.2, 0.4, 0.6]) {
    let low = Infinity
    let high = -Infinity

    for (let column = 0; column < 10; column += 1) {
      const fx = 0.1 + (0.8 * column) / 9
      const boxPoint = patchBox(box.left + box.width * fx, box.top + box.height * fy, 3)
      const color = await sampleColor(file, meta, boxPoint, dpr)
      const value = (color.r + color.g + color.b) / 3

      low = Math.min(low, value)
      high = Math.max(high, value)
    }

    worst = Math.max(worst, high - low)
  }

  return worst
}

async function readGenerate(driver, panelSelector = '[data-image-prompt-input]') {
  // A price that just arrived resizes the button. The rim follows in the same frame, before paint.
  await driver.evaluate(
    `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))`,
  )

  return driver.evaluate(generateReadExpression(panelSelector))
}

/**
 * Saves a DPR 2 viewport shot and a crop of the prompt bar for visual comparison.
 */
async function shootDpr2(context, name) {
  const { driver, width, height } = context

  await driver.evaluate(`(() => {
    const surfaces = document.querySelectorAll(
      '[data-landmark="prompt-bar-surface"], [data-landmark="prompt-bar-body"]',
    )
    for (const surface of surfaces) surface.style.backgroundImage = ''
  })()`)
  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
  await driver.evaluate(
    'new Promise((resolve) => { requestAnimationFrame(() => { requestAnimationFrame(resolve) }) })',
  )

  const barBox = await driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    if (bar === null) return null
    const box = bar.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  })()`)
  const file = await driver.captureScreenshot(`p22-${name}-${String(width)}`)

  if (barBox !== null) {
    const meta = await sharp(file).metadata()
    const left = Math.max(0, Math.round(barBox.left * 2) - 8)
    const top = Math.max(0, Math.round(barBox.top * 2) - 8)
    const cropWidth = Math.min(meta.width - left, Math.round(barBox.width * 2) + 16)
    const cropHeight = Math.min(meta.height - top, Math.round(barBox.height * 2) + 16)
    const crop = path.join(path.dirname(file), `p22-${name}-${String(width)}-bar.png`)

    await sharp(file).extract({ left, top, width: cropWidth, height: cropHeight }).toFile(crop)
    console.log(`# screenshot ${crop}`)
  }

  await driver.setViewport(width, height, 1)
  await driver.waitFor('window.devicePixelRatio === 1', WAIT_MS, 'the DPR 1 viewport')

  return file
}

async function liquid(context) {
  const { driver, width } = context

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
  assertRimShape(enabled, 'the enabled bar')
  assertButtonSurface(enabled, 'the enabled button')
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
  assert(enabled.blendCount === 0, `the field still has ${String(enabled.blendCount)} blend layers`)
  assert(
    !enabled.panelBackgroundImage.includes('conic-gradient') &&
      !enabled.panelBackgroundImage.includes('radial-gradient'),
    `the field background still has a bloom, ${enabled.panelBackgroundImage}`,
  )
  assert(enabled.panelMaskImage === 'none', `the field mask is ${enabled.panelMaskImage}`)
  assert(
    enabled.buttonClassName.includes('accent-surface'),
    'the generate button has no accent glow',
  )
  assert(
    enabled.surfaceStop !== null && enabled.surfaceStop === 'rgba(0, 0, 0, 0)',
    `the shape still paints a grey field, surface ${String(enabled.surfaceStop)}`,
  )
  await flattenBackdrop(driver)
  const enabledShot = await driver.captureScreenshot(`liquid-enabled-glass-${String(width)}`)
  const enabledGlass = await readFieldGlass(enabledShot, enabled)

  await assertCornerUnderButton(enabled, 'the enabled button')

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

  await shootDpr2(context, 'enabled')

  await driver.hover('[data-image-prompt-bar] [data-landmark="generate-action"] button')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.matches(':hover') === true`,
    WAIT_MS,
    'the hovered generate button',
  )

  const hover = await readGenerate(driver)

  assert(hover !== null, 'the hovered generate button is missing')
  assertRimShape(hover, 'the hovered bar')
  assertButtonSurface(hover, 'the hovered button')

  await assertCornerUnderButton(hover, 'the hovered button')
  await shootDpr2(context, 'hover')
}

async function liquidDisabled(context) {
  const { driver, width } = context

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
  assertRimShape(disabled, 'the disabled bar')
  assertButtonSurface(disabled, 'the disabled button')
  assertConcentric(disabled, 'the disabled field')
  assert(
    strokeAlpha(disabled.rimStroke) >= 0.09,
    `the disabled rim alpha is ${String(strokeAlpha(disabled.rimStroke))}`,
  )
  assert(
    disabled.blendCount === 0,
    `the disabled field still has ${String(disabled.blendCount)} blend layers`,
  )
  assert(
    !disabled.panelBackgroundImage.includes('conic-gradient') &&
      !disabled.panelBackgroundImage.includes('radial-gradient'),
    `the disabled field background still has a bloom, ${disabled.panelBackgroundImage}`,
  )
  assert(
    disabled.panelMaskImage === 'none',
    `the disabled field mask is ${disabled.panelMaskImage}`,
  )

  const disabledShot = await driver.captureScreenshot(`liquid-disabled-${String(width)}`)
  const disabledRims = await bottomEdgeRims(disabledShot, disabled)

  assert(disabledRims <= 1, `the disabled field bottom edge has ${String(disabledRims)} rims`)
  await assertCornerUnderButton(disabled, 'the disabled button')

  await setDpr2(context)
  const dpr2 = await readGenerate(driver)

  assert(dpr2 !== null && dpr2.dpr === 2, 'the disabled button is not read at DPR 2')

  await paintBackdrop(driver, '#ffffff')
  const lightFile = await driver.captureScreenshot(`p23-disabled-light-${String(width)}`)
  const lightSamples = await sampleButtonGrid(lightFile, dpr2)

  await paintBackdrop(driver, '#000000')
  const darkFile = await driver.captureScreenshot(`p23-disabled-dark-${String(width)}`)
  const darkSamples = await sampleButtonGrid(darkFile, dpr2)

  for (let index = 0; index < lightSamples.length; index += 1) {
    const diff = channelDiff(lightSamples[index], darkSamples[index])

    assert(
      diff <= 1,
      `disabled button point ${String(index)} moves ${String(diff)} levels between a light and a dark backdrop`,
    )
  }

  await clearBackdrop(driver)
  const rimFile = await driver.captureScreenshot(`p23-disabled-rim-${String(width)}`)
  const rimSamples = await sampleFieldUnderButton(rimFile, dpr2)
  const fill = parseColor(dpr2.buttonBackground)

  assert(fill !== null, 'the disabled button has no fill color')

  for (let index = 0; index < rimSamples.length; index += 1) {
    const diff = channelDiff(rimSamples[index], fill)

    assert(
      diff <= 2,
      `the field shows through the disabled button at point ${String(index)}, ${String(diff)} levels off the fill`,
    )
  }

  await hideGlassText(driver)
  const evenFile = await driver.captureScreenshot(`p23-field-glass-${String(width)}`)
  const evenMeta = await sharp(evenFile).metadata()
  const fieldEvenness = await sampleGridEvenness(
    evenFile,
    evenMeta,
    {
      left: dpr2.panelLeft,
      top: dpr2.panelTop,
      width: dpr2.panelWidth,
      height: dpr2.panelBottom - dpr2.panelTop,
    },
    dpr2.dpr,
  )

  assert(
    dpr2.chipLeft !== null &&
      dpr2.chipRight !== null &&
      dpr2.chipTop !== null &&
      dpr2.chipHeight !== null,
    'the empty chip is missing',
  )

  const chipEvenness = await sampleGridEvenness(
    evenFile,
    evenMeta,
    {
      left: dpr2.chipLeft,
      top: dpr2.chipTop,
      width: dpr2.chipRight - dpr2.chipLeft,
      height: dpr2.chipHeight,
    },
    dpr2.dpr,
  )

  await showGlassText(driver)

  // The body sheen is vertical, so a real bloom is the only horizontal change.
  assert(
    fieldEvenness <= chipEvenness + 2,
    `the field row varies ${fieldEvenness.toFixed(1)} levels, the empty chip ${chipEvenness.toFixed(1)}`,
  )

  await driver.setViewport(context.width, context.height, 1)
  await shootDpr2(context, 'disabled-empty')
}

async function enterToolMode(driver, tool) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await driver.click(`[data-tool-picker-row="${tool}"]`)
}

async function liquidTool(context) {
  const { driver, width } = context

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
  assertRimShape(tool, 'the tool bar')
  assertButtonSurface(tool, 'the tool button')
  assert(
    tool.panelBottom - tool.top >= 4,
    `the tool button does not rise into the slot, overlap ${tool.panelBottom - tool.top}`,
  )
  assert(tool.hasCurve, 'the tool liquid shape has no concave fillet')

  await flattenBackdrop(driver)
  const toolShot = await driver.captureScreenshot(`liquid-tool-glass-${String(width)}`)
  const toolGlass = await readFieldGlass(toolShot, tool)

  // The narrow verb button leaves the slot corner beside it, so the rim hides the corner.
  assert(
    toolGlass.fillDiff <= 2,
    `the slot fill ${JSON.stringify(toolGlass.fieldFill)} is ${String(toolGlass.fillDiff)} levels off the chip fill ${JSON.stringify(toolGlass.chipFill)}`,
  )
  assert(
    toolGlass.rimDiff <= 3,
    `the slot rim ${JSON.stringify(toolGlass.fieldRim)} is ${String(toolGlass.rimDiff)} levels off the chip rim ${JSON.stringify(toolGlass.chipRim)}`,
  )

  await shootDpr2(context, 'tool-mode')
}

async function liquidMask(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-landmark="generate-action"]')`,
    WAIT_MS,
    'the generate button',
  )

  await selectLocalImageModel(driver)
  await driver.clickLabel('Mask')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    15_000,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar] [data-mask-mode]')`,
    WAIT_MS,
    'the mask mode bar',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-fill[d]')`,
    WAIT_MS,
    'the mask liquid shape',
  )

  const mask = await readGenerate(driver)

  assert(mask !== null, 'the mask generate button is missing')
  assertRimShape(mask, 'the mask bar')
  assertButtonSurface(mask, 'the mask button')
  assert(mask.hasCurve, 'the mask liquid shape has no concave fillet')

  await assertCornerUnderButton(mask, 'the mask button')
  await shootDpr2(context, 'mask-mode')
}

async function liquidSubmitting(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled generate button',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-liquid-shape] .liquid-fill[d]')`,
    WAIT_MS,
    'the enabled liquid shape',
  )

  await driver.send('Network.enable')
  await driver.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 3000,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })

  await driver.click('[data-image-prompt-bar] [data-landmark="generate-action"] button')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.getAttribute('aria-busy') === 'true'`,
    WAIT_MS,
    'the submitting generate button',
  )

  const submitting = await readGenerate(driver)

  assert(submitting !== null, 'the submitting generate button is missing')
  assert(submitting.disabled, 'the submitting generate button is not disabled')
  assert(submitting.hasSpinner, 'the submitting generate button has no spinner')
  assert(
    !submitting.buttonClassName.includes('accent-surface'),
    'the submitting generate button still glows',
  )
  assert(
    submitting.buttonClassName.includes('bg-accent-disabled'),
    'the submitting generate button has no solid fill',
  )
  assertRimShape(submitting, 'the submitting bar')
  assertButtonSurface(submitting, 'the submitting button')

  await assertCornerUnderButton(submitting, 'the submitting button')
  await shootDpr2(context, 'disabled-submitting')

  await driver.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })
}

export const widths = [1440, 2560]

export const globs = ['src/features/image-generator/**']

export const liquidGenerateCases = [
  { name: 'liquid/enabled', run: liquid, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/disabled', run: liquidDisabled },
  { name: 'liquid/tool-mode', run: liquidTool, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/mask-mode', run: liquidMask, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/submitting', run: liquidSubmitting, serverEnv: { OPENROUTER_MOCK: '1' } },
]
