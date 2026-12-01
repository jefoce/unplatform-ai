import { gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

const WAIT_MS = 15_000

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function readGenerate(driver) {
  return driver.evaluate(`(() => {
    const button = document.querySelector(
      '[data-image-prompt-bar] [data-landmark="generate-action"] button',
    )
    const field = document.querySelector('[data-image-prompt-input]')
    const frame = document.querySelector('[data-liquid-generate]')
    const glow = frame?.querySelector('.liquid-glow') ?? null
    if (button === null || field === null || frame === null) return null
    const box = button.getBoundingClientRect()
    const fieldBox = field.getBoundingClientRect()
    const clip = button.style.clipPath
    const match = /M\\s+([\\d.]+)/.exec(clip)
    return {
      width: box.width,
      height: box.height,
      right: box.right,
      fieldRight: fieldBox.right,
      clip,
      fillet: match === null ? null : Number.parseFloat(match[1]),
      hasGlow: glow !== null,
      glowAnimation: glow === null ? null : getComputedStyle(glow).animationName,
      disabled: button.disabled,
    }
  })()`)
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
  await driver.waitFor(`window.__e2e.exists('.liquid-glow')`, WAIT_MS, 'the liquid glow')
  await driver.waitFor(
    `(() => {
      const button = document.querySelector(
        '[data-image-prompt-bar] [data-landmark="generate-action"] button',
      )
      if (button === null) return false
      const match = /M\\s+([\\d.]+)/.exec(button.style.clipPath)
      if (match === null) return false
      const ratio = Number.parseFloat(match[1]) / button.getBoundingClientRect().width
      return ratio >= 0.3 && ratio <= 0.4
    })()`,
    WAIT_MS,
    'the measured fillet',
  )

  const enabled = await readGenerate(driver)

  assert(enabled !== null, 'the generate button is missing')
  assert(enabled.height >= 44 && enabled.height <= 52, `generate height ${enabled.height}`)
  assert(
    Math.abs(enabled.right - enabled.fieldRight) <= 0.5,
    'generate right edge is off the field',
  )
  assert(enabled.hasGlow, 'enabled generate shows no glow')
  assert(enabled.clip.startsWith('path('), `generate clip is ${enabled.clip}`)
  assert(enabled.fillet !== null, 'the fillet path has no radius')
  assert(
    enabled.fillet / enabled.width >= 0.3 && enabled.fillet / enabled.width <= 0.4,
    `fillet covers ${String(enabled.fillet / enabled.width)} of the width`,
  )

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })

  const reduced = await readGenerate(driver)

  assert(reduced !== null && reduced.hasGlow, 'reduced motion drops the glow')
  assert(reduced.glowAnimation === 'none', `reduced motion animates ${reduced.glowAnimation}`)

  await driver.send('Emulation.setEmulatedMedia', { features: [] })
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

  const disabled = await readGenerate(driver)

  assert(disabled !== null, 'the disabled generate button is missing')
  assert(!disabled.hasGlow, 'disabled generate still glows')
  assert(disabled.clip.startsWith('path('), `disabled generate clip is ${disabled.clip}`)
  assert(disabled.disabled, 'generate is not disabled without a provider')
}

export const widths = [1440]

export const globs = ['src/features/image-generator/**']

export const liquidGenerateCases = [
  { name: 'liquid/enabled', run: liquid, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'liquid/disabled', run: liquidDisabled },
]
