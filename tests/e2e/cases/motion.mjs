import sharp from 'sharp'

import { gotoTab, openApp, setPrompt, setView } from '../lib/dom.mjs'
import { createImageRecord } from '../lib/server.mjs'

const ACCENT_SELECTOR = 'button.accent-surface'
const FRAME_GAP_MS = 6000
const MAX_DIFF_RATIO = 0.005
const CHANNEL_TOLERANCE = 8

async function accentButtonBox(driver) {
  return driver.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(ACCENT_SELECTOR)})
    if (button === null) return null
    const box = button.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })()`)
}

async function accentFrame(driver) {
  const box = await accentButtonBox(driver)

  if (box === null) {
    throw new Error('No Generate accent button')
  }

  const shot = await driver.send('Page.captureScreenshot', {
    format: 'png',
    clip: { ...box, scale: 1 },
  })

  return Buffer.from(shot.data, 'base64')
}

async function forceHover(driver) {
  await driver.send('DOM.enable')
  await driver.send('CSS.enable')

  const { root } = await driver.send('DOM.getDocument')

  const { nodeId } = await driver.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: ACCENT_SELECTOR,
  })

  if (nodeId === 0) {
    throw new Error('No Generate accent node')
  }

  await driver.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
}

/**
 * Pins every running animation to one phase.
 * A hidden Chrome throttles frames, so wall-clock capture alone drifts.
 */
async function seekAccent(driver, currentTime) {
  await driver.evaluate(`(() => {
    for (const animation of document.getAnimations()) {
      animation.pause()
      animation.currentTime = ${String(currentTime)}
    }
  })()`)
}

/**
 * The accent ring returns to its start after one six second period.
 * Two frames one period apart must match.
 */
async function generateAccentFrames(context) {
  const { driver } = context

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  })
  await openApp(context)
  await gotoTab(driver, 'Video')
  await setPrompt(driver, 'e2e accent frame')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(ACCENT_SELECTOR)})`,
    10_000,
    'the accent Generate button',
  )
  await forceHover(driver)
  await new Promise((resolve) => {
    setTimeout(resolve, 400)
  })
  await seekAccent(driver, 0)

  const first = await accentFrame(driver)

  await new Promise((resolve) => {
    setTimeout(resolve, FRAME_GAP_MS)
  })
  await seekAccent(driver, FRAME_GAP_MS)

  const second = await accentFrame(driver)
  const [left, right] = await Promise.all([
    sharp(first).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(second).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ])

  if (left.info.width !== right.info.width || left.info.height !== right.info.height) {
    throw new Error('Shimmer frames have different sizes')
  }

  const pixels = left.info.width * left.info.height
  let differing = 0

  for (let index = 0; index < left.data.length; index += 4) {
    const isDifferent =
      Math.abs(left.data[index] - right.data[index]) > CHANNEL_TOLERANCE ||
      Math.abs(left.data[index + 1] - right.data[index + 1]) > CHANNEL_TOLERANCE ||
      Math.abs(left.data[index + 2] - right.data[index + 2]) > CHANNEL_TOLERANCE
    if (isDifferent) {
      differing += 1
    }
  }

  const ratio = differing / pixels

  console.log(
    `accent frames: ${String(differing)}/${String(pixels)} differ (${String((ratio * 100).toFixed(2))}%)`,
  )

  if (ratio > MAX_DIFF_RATIO) {
    throw new Error(`Accent frames differ in ${String((ratio * 100).toFixed(2))}% of pixels`)
  }
}

/**
 * The grace pill still fades on its transition.
 * The glow stops breathing under reduce.
 */
async function reducedMotionStillsGlow(context) {
  const { driver, server } = context
  const startedAt = Date.now()

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  await createImageRecord(server, `e2e reduced motion ${String(startedAt)}`)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  const isReduced = await driver.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`)

  if (!isReduced) {
    throw new Error('Chrome did not emulate reduced motion')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-grace-cancel]')`,
    10_000,
    'the grace cancel pill',
  )

  await driver.waitFor(
    `(() => {
      const pill = window.__e2e.bySelector('[data-grace-cancel]')
      if (pill === null) return false
      return Number(getComputedStyle(pill).opacity) < 0.9
    })()`,
    10_000,
    'the grace pill to fade below 0.9',
  )

  const hasGlowAnimation = await driver.evaluate(`(() => {
    const glow = window.__e2e.bySelector('[data-tone="gray"] .pending-glow')
    if (glow === null) return false
    return glow.getAnimations().length > 0
  })()`)

  if (hasGlowAnimation) {
    throw new Error('The active card glow keeps its breath under reduced motion')
  }
}

export const widths = [1440, 2560]

export const globs = ['src/ui/**', 'src/app/globals.css']

export const motionCases = [
  {
    name: 'motion/reduced-motion-stills-glow',
    run: reducedMotionStillsGlow,
    // A hidden harness tab polls slowly, so keep the grace stage open until the first fetch.
    serverEnv: { E2E_SUBMIT_GRACE_MS: '20000' },
  },
  {
    name: 'motion/generate-accent-frames',
    run: generateAccentFrames,
  },
]
