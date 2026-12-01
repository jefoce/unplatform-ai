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
      panelBackground: panelStyle.backgroundColor,
      panelShadow: panelStyle.boxShadow,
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
      hasCurve: path.includes('Q'),
      radius: shape.dataset.liquidRadius ?? null,
      fill: getComputedStyle(fill).fill,
      gradientStop: gradientStop === null ? null : getComputedStyle(gradientStop).stopColor,
      surfaceStop: surfaceStop === null ? null : getComputedStyle(surfaceStop).stopColor,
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
  assert(enabled.height >= 28 && enabled.height <= 36, `generate height ${enabled.height}`)
  assert(
    Math.abs(enabled.right - enabled.panelRight) <= 0.5,
    'generate right edge is off the panel',
  )
  assert(
    enabled.top - enabled.panelBottom >= 8,
    `the chips row lost its margin, gap ${enabled.top - enabled.panelBottom}`,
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
    enabled.panelBackground === 'rgba(0, 0, 0, 0)',
    `the panel keeps its own fill ${enabled.panelBackground}`,
  )
  assert(enabled.panelShadow === 'none', `the panel keeps its own rim ${enabled.panelShadow}`)
  assert(
    enabled.chipBottom !== null && Math.abs(enabled.bottom - enabled.chipBottom) <= 0.5,
    'generate is off the chip bottom',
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
  assert(enabled.fill.includes('gradient'), `enabled fill is ${enabled.fill}`)
  assert(
    enabled.blendBackground !== null && enabled.blendBackground.includes(ACCENT),
    `the enabled blend is ${String(enabled.blendBackground)}`,
  )
  assert(
    enabled.buttonClassName.includes('accent-surface'),
    'the generate button has no accent glow',
  )
  assert(
    enabled.surfaceStop !== null && enabled.surfaceStop === 'rgba(0, 0, 0, 0)',
    `the shape still paints a grey field, surface ${String(enabled.surfaceStop)}`,
  )
  assert(
    enabled.bodyBackground === enabled.glassBackground,
    `the field glass is ${String(enabled.bodyBackground)}, not ${String(enabled.glassBackground)}`,
  )
  assert(
    enabled.bodyBackdrop === enabled.glassBackdrop,
    `the field blur is ${String(enabled.bodyBackdrop)}, not ${String(enabled.glassBackdrop)}`,
  )
  assert(
    enabled.blendBackground !== null && enabled.blendBackground.includes('conic-gradient'),
    `the bottom blend is ${String(enabled.blendBackground)}`,
  )
  assert(
    enabled.blendMask !== null &&
      enabled.blendMask.includes('radial-gradient') &&
      enabled.blendMask.includes('transparent'),
    `the bottom blend mask is ${String(enabled.blendMask)}`,
  )
  assert(
    enabled.blendAnimation === 'accent-ring-spin' && enabled.blendDuration === '6s',
    `the bottom blend runs ${String(enabled.blendAnimation)} for ${String(enabled.blendDuration)}`,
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
    disabled.buttonClassName.includes('bg-disabled-surface'),
    'disabled generate is not neutral',
  )
  assert(disabled.hasCurve, 'the disabled liquid shape has no fillet')
  assert(disabled.disabled, 'generate is not disabled without a provider')
  assert(
    disabled.blendBackground === null || !disabled.blendBackground.includes(ACCENT),
    `disabled blend is still accent ${String(disabled.blendBackground)}`,
  )
  assert(disabled.blendAnimation === 'none', 'disabled blend still animates')
  assert(
    disabled.blendOpacity !== null && Number(disabled.blendOpacity) < 0.2,
    `disabled blend opacity ${String(disabled.blendOpacity)}`,
  )

  await driver.captureScreenshot('liquid-disabled')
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
  assert(tool.height >= 28 && tool.height <= 36, `tool generate height ${tool.height}`)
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
  assert(tool.top - tool.panelBottom >= 8, 'the tool shape does not bridge the gap')
  assert(tool.hasCurve, 'the tool liquid shape has no concave fillet')

  await driver.captureScreenshot('liquid-tool')
}

export const widths = [1440]

export const globs = ['src/features/image-generator/**']

export const liquidGenerateCases = [
  { name: 'liquid/enabled', run: liquid, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/disabled', run: liquidDisabled },
  { name: 'liquid/tool-mode', run: liquidTool, serverEnv: { OPENROUTER_MOCK: '1' } },
]
