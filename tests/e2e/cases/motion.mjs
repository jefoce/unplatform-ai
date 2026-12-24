import sharp from 'sharp'

import { gotoTab, openApp, setPrompt, setView } from '../lib/dom.mjs'
import { createImageRecord } from '../lib/server.mjs'

const ACCENT_SELECTOR = 'button.accent-surface'
const FRAME_GAP_MS = 6000
const MAX_DIFF_RATIO = 0.005
const CHANNEL_TOLERANCE = 8
const FACE_SPREAD_MAX = 24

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
 * The gradient belongs to the rim. Beside the label one row has one colour,
 * so a wedge under it means the ring mask lost its cut-out.
 */
async function assertFaceIsPlain(frame) {
  const { data, info } = await sharp(frame).raw().toBuffer({ resolveWithObject: true })
  const y = info.height - 8
  const reds = []

  for (let x = 20; x < info.width - 20; x += 1) {
    reds.push(data[(y * info.width + x) * info.channels])
  }

  const spread = Math.max(...reds) - Math.min(...reds)

  console.log(`accent face spread ${String(spread)}`)

  if (spread > FACE_SPREAD_MAX) {
    throw new Error(`The accent gradient covers the button face, spread ${String(spread)}`)
  }
}

/** True while the ring turns. It must rest unless the button is hovered. */
async function isAccentRunning(driver) {
  return driver.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(ACCENT_SELECTOR)})
    return button.getAnimations().some((animation) => {
      return animation.animationName === 'accent-ring-spin' && animation.playState === 'running'
    })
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

  if (await isAccentRunning(driver)) {
    throw new Error('The accent ring turns on an idle page')
  }

  await driver.evaluate(`(() => {
    document.querySelector(${JSON.stringify(ACCENT_SELECTOR)}).focus({ focusVisible: true })
  })()`)

  if (await isAccentRunning(driver)) {
    throw new Error('The accent ring turns on keyboard focus')
  }

  await forceHover(driver)

  if (!(await isAccentRunning(driver))) {
    throw new Error('The accent ring does not turn on hover')
  }

  await new Promise((resolve) => {
    setTimeout(resolve, 400)
  })
  await seekAccent(driver, 0)

  const first = await accentFrame(driver)

  await assertFaceIsPlain(first)
  await seekAccent(driver, FRAME_GAP_MS / 2)

  const opposite = await accentFrame(driver)

  await assertFaceIsPlain(opposite)

  if (first.equals(opposite)) {
    throw new Error('The accent ring does not turn on hover')
  }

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

function reducedMotionSnapshot(driver) {
  return driver.evaluate(`(() => {
    const active = document.querySelector('[data-pending-effect] .pending-tone.opacity-100')
    const cancel = document.querySelector('[data-grace-cancel]')
    const pill = document.querySelector('[data-status-pill]')
    const mark = pill?.querySelector('[role="status"], [role="img"]') ?? null
    const names = (node) => {
      return node === null ? [] : node.getAnimations().map((animation) => animation.animationName || 'unnamed')
    }

    return {
      cancelLabel: cancel?.getAttribute('aria-label') ?? null,
      cancelOpacity: cancel === null ? null : Number(getComputedStyle(cancel).opacity),
      pendingRect:
        active === null
          ? null
          : {
              width: active.getBoundingClientRect().width,
              height: active.getBoundingClientRect().height,
            },
      glow: names(active?.querySelector('.pending-glow') ?? null),
      halo: names(active?.querySelector('.pending-halo') ?? null),
      ring: names(active?.querySelector('.pending-ring') ?? null),
      spinner: names(mark),
      cancel: names(cancel),
      pillOpacity: pill === null ? null : Number(getComputedStyle(pill).opacity),
    }
  })()`)
}

/**
 * Reduce stops every waiting animation, keeps the UI visible and lets the
 * countdown and cancel work. Removing reduce restores the normal animations.
 */
async function reducedMotionStillsGlow(context) {
  const { driver, server } = context
  const startedAt = Date.now()

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  const created = await createImageRecord(server, `e2e reduced motion ${String(startedAt)}`)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  const isReduced = await driver.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`)

  if (!isReduced) {
    throw new Error('Chrome did not emulate reduced motion')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-grace-cancel]') && window.__e2e.exists('[data-pending-effect]')`,
    10_000,
    'the grace cancel pill and pending effect',
  )
  const initial = await reducedMotionSnapshot(driver)

  if (initial.cancelLabel === null || initial.pendingRect === null) {
    throw new Error(`The waiting card is missing under reduced motion: ${JSON.stringify(initial)}`)
  }

  await new Promise((resolve) => {
    setTimeout(resolve, 1200)
  })
  const reduced = await reducedMotionSnapshot(driver)
  const running = [
    ...reduced.glow.map((name) => `glow ${name}`),
    ...reduced.halo.map((name) => `halo ${name}`),
    ...reduced.ring.map((name) => `ring ${name}`),
    ...reduced.spinner.map((name) => `spinner ${name}`),
    ...reduced.cancel.map((name) => `cancel ${name}`),
  ]

  if (running.length > 0) {
    throw new Error(`Reduced motion leaves waiting animations running: ${running.join(', ')}`)
  }

  if (reduced.cancelOpacity === null || reduced.cancelOpacity < 0.99) {
    throw new Error(`The grace cancel faded under reduced motion: ${String(reduced.cancelOpacity)}`)
  }

  if (
    reduced.pendingRect === null ||
    reduced.pendingRect.width < 1 ||
    reduced.pendingRect.height < 1 ||
    reduced.pillOpacity === null ||
    reduced.pillOpacity < 0.99
  ) {
    throw new Error(`Reduced motion hid the waiting UI: ${JSON.stringify(reduced)}`)
  }

  if (reduced.cancelLabel === initial.cancelLabel) {
    throw new Error(
      `The grace countdown stopped under reduced motion: ${String(reduced.cancelLabel)}`,
    )
  }

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  })
  await new Promise((resolve) => {
    setTimeout(resolve, 120)
  })
  const restored = await reducedMotionSnapshot(driver)

  if (
    !restored.glow.includes('pending-breathe') ||
    !restored.halo.includes('pending-ring-spin') ||
    !restored.ring.includes('pending-ring-spin') ||
    !restored.spinner.includes('ui-spin') ||
    !restored.cancel.includes('grace-fade')
  ) {
    throw new Error(`Normal waiting animations did not return: ${JSON.stringify(restored)}`)
  }

  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  await driver.click('[data-grace-cancel]')
  await driver.waitFor(
    `!window.__e2e.exists('[data-grace-cancel]')`,
    15_000,
    'the cancelled grace cancel pill to close',
  )
  const images = await server.api(`/api/images?ids=${created.id}`)

  if (images.items.some((record) => record.id === created.id)) {
    throw new Error('The cancelled image record is still listed')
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
