import sharp from 'sharp'

import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const PINCH_FACTOR = 0.01
const STAGE = '[data-mask-stage]'
const IMAGE = '[data-mask-image]'
const RING = '[data-mask-brush-cursor]'
const PERCENT = '[data-mask-stage] [aria-live="polite"]'
const HAND = '[data-mask-toolbar] [aria-label="Hand"]'
const BRUSH = '[data-mask-toolbar] [aria-label="Brush"]'
const FIT = '[data-mask-stage] [aria-label="Fit to screen"]'

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function rectOf(driver, selector) {
  const rect = await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const box = node.getBoundingClientRect()
    return { x: box.x, y: box.y, width: box.width, height: box.height }
  })()`)

  if (rect === null) {
    throw new Error(`Missing ${selector}`)
  }

  return rect
}

async function openSurface(context, menuLabel, prompt) {
  const { driver, server } = context
  const record = await seedImage(server, prompt, { aspectRatio: '16:9' })

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open image details"]').length >= 1`,
    WAIT_MS,
    'the seeded image tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(
    `window.__e2e.exists('[data-zoom-layer]')`,
    WAIT_MS,
    'the preview zoom layer',
  )
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
  await driver.waitFor(
    `[...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].some((node) => node.innerText.trim() === ${JSON.stringify(menuLabel)})`,
    WAIT_MS,
    `the ${menuLabel} tool item`,
  )
  await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(menuLabel)})
    if (item !== undefined) item.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(STAGE)})`,
    WAIT_MS,
    `the ${menuLabel} stage`,
  )
  await driver.mouseClick(BRUSH)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(PERCENT)})`,
    WAIT_MS,
    'the zoom percent',
  )

  return record
}

function visibleDot(stage, image, dot) {
  const left = Math.max(stage.x, image.x)
  const top = Math.max(stage.y, image.y)
  const right = Math.min(stage.x + stage.width, image.x + image.width)
  const bottom = Math.min(stage.y + stage.height, image.y + image.height)

  return {
    x: left + (right - left) * dot.fx,
    y: top + (bottom - top) * dot.fy,
  }
}

async function moveTo(driver, point) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await sleep(120)
}

async function zoomPercent(driver) {
  const value = await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(PERCENT)})
    if (node === null) return null
    return Number.parseInt(node.textContent ?? '', 10)
  })()`)

  if (!Number.isFinite(value)) {
    throw new Error('The zoom percent is missing')
  }

  return value
}

async function wheel(driver, point, deltaY, modifiers) {
  await driver.evaluate(`(() => {
    window.__e2eWheelDelta = null
    window.addEventListener(
      'wheel',
      (event) => {
        window.__e2eWheelDelta = event.deltaY
      },
      { once: true, capture: true },
    )
  })()`)
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: point.x,
    y: point.y,
    deltaX: 0,
    deltaY,
    modifiers,
  })
  await sleep(140)

  const seen = await driver.evaluate('window.__e2eWheelDelta')

  return Number.isFinite(seen) ? seen : null
}

/**
 * Drives a real wheel event until the control reads the target percent.
 * A pinch is a ctrl wheel, the same event a trackpad sends.
 */
async function wheelTo(driver, point, target, mode) {
  let deltaScale = 1

  for (let attempt = 0; attempt < 80; attempt += 1) {
    const percent = await zoomPercent(driver)

    if (percent === target) {
      return percent
    }

    if (mode === 'pinch') {
      const delta = -Math.log(target / percent) / (PINCH_FACTOR * deltaScale)

      if (Math.abs(delta) < 0.5) {
        return percent
      }

      const seen = await wheel(driver, point, delta, 2)

      // Chrome multiplies the dispatched wheel delta by the display scale factor.
      if (Number.isFinite(seen) && seen !== 0) {
        deltaScale = Math.abs(seen / delta)
      }
    } else {
      await wheel(driver, point, percent < target ? -120 : 120, 0)
    }

    await driver.waitFor(
      `(() => {
        const node = document.querySelector(${JSON.stringify(PERCENT)})
        if (node === null) return false
        return Number.parseInt(node.textContent ?? '', 10) !== ${String(percent)}
      })()`,
      WAIT_MS,
      `a zoom step from ${String(percent)}%`,
    )
  }

  throw new Error(
    `The stage is stuck at ${String(await zoomPercent(driver))}%, wanted ${String(target)}%`,
  )
}

async function captureClip(driver, center, radius) {
  const clip = {
    x: Math.round(center.x - radius),
    y: Math.round(center.y - radius),
    width: radius * 2,
    height: radius * 2,
    // A scale of one lets Chrome render the clip at the device DPR without resampling it.
    scale: 1,
  }
  const shot = await driver.send('Page.captureScreenshot', { format: 'png', clip })
  const { data, info } = await sharp(Buffer.from(shot.data, 'base64'))
    .raw()
    .toBuffer({ resolveWithObject: true })
  // The output width is the real pixels per CSS pixel, DPR included.
  const scale = info.width / clip.width

  return {
    data,
    channels: info.channels,
    width: info.width,
    height: info.height,
    left: clip.x * scale,
    top: clip.y * scale,
    scale,
  }
}

function pixelAt(frame, x, y) {
  const offset = (y * frame.width + x) * frame.channels

  return [frame.data[offset], frame.data[offset + 1], frame.data[offset + 2]]
}

function changedCentroid(before, after) {
  let weight = 0
  let sumX = 0
  let sumY = 0

  for (let y = 0; y < before.height; y += 1) {
    for (let x = 0; x < before.width; x += 1) {
      const [r0, g0, b0] = pixelAt(before, x, y)
      const [r1, g1, b1] = pixelAt(after, x, y)
      const diff = Math.max(Math.abs(r0 - r1), Math.abs(g0 - g1), Math.abs(b0 - b1))

      if (diff < 10) {
        continue
      }

      weight += diff
      sumX += (x + 0.5) * diff
      sumY += (y + 0.5) * diff
    }
  }

  if (weight === 0) {
    return null
  }

  return { x: before.left + sumX / weight, y: before.top + sumY / weight }
}

function changedCount(before, after) {
  let count = 0

  for (let y = 0; y < before.height; y += 1) {
    for (let x = 0; x < before.width; x += 1) {
      const [r0, g0, b0] = pixelAt(before, x, y)
      const [r1, g1, b1] = pixelAt(after, x, y)
      const diff = Math.max(Math.abs(r0 - r1), Math.abs(g0 - g1), Math.abs(b0 - b1))

      if (diff >= 10) {
        count += 1
      }
    }
  }

  return count
}

async function waitRingAt(driver, point) {
  const isAtPoint = `(() => {
    const ring = document.querySelector(${JSON.stringify(RING)})
    if (ring === null) return false
    const box = ring.getBoundingClientRect()
    if (box.width < 4) return false
    const centerX = box.x + box.width / 2
    const centerY = box.y + box.height / 2
    const opacity = Number.parseFloat(getComputedStyle(ring).opacity)
    return Math.abs(centerX - ${String(point.x)}) <= 1.5 && Math.abs(centerY - ${String(point.y)}) <= 1.5 && opacity > 0.5
  })()`

  // A dropped pointermove leaves the ring at its old spot, so move again while polling.
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (await driver.evaluate(isAtPoint)) {
      return
    }

    await moveTo(driver, point)
    await sleep(150)
  }

  throw new Error('the brush ring on the pointer')
}

async function waitRingGone(driver) {
  await driver.waitFor(
    `(() => {
      const ring = document.querySelector(${JSON.stringify(RING)})
      if (ring === null) return true
      return Number.parseFloat(getComputedStyle(ring).opacity) < 0.5
    })()`,
    WAIT_MS,
    'the brush ring to leave',
  )
}

/**
 * Proves the ring paints pixels on screen by diffing the same clip with the
 * ring shown and hidden. A capture can race the compositor, so repeat the
 * pair until it shows the ring or the wait runs out.
 */
async function assertRing(driver, point, label) {
  const deadline = Date.now() + WAIT_MS
  let ring = null
  let count = 0

  for (;;) {
    await moveTo(driver, point)
    await waitRingAt(driver, point)
    ring = await rectOf(driver, RING)
    const withRing = await captureClip(driver, point, 80)

    await moveTo(driver, { x: 5, y: 5 })
    await waitRingGone(driver)
    const withoutRing = await captureClip(driver, point, 80)
    count = changedCount(withRing, withoutRing)

    if (count >= 6 || Date.now() >= deadline) {
      break
    }
  }

  await moveTo(driver, point)
  await waitRingAt(driver, point)
  await driver.captureScreenshot(`D8-${label}-ring`)

  if (count < 6) {
    throw new Error(
      `The brush ring is invisible at ${label}: ${String(count)} px, width ${String(ring.width)}`,
    )
  }

  console.log(`# ${label} ring ${String(ring.width)}px wide, ${String(count)} changed px`)
}

async function paintDot(driver, point) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function imagePixelScale(driver, image) {
  const natural = await driver.evaluate(`(() => {
    const node = document.querySelector('[data-mask-image] img')
    if (node === null) return null
    return { width: node.naturalWidth, height: node.naturalHeight }
  })()`)

  if (natural === null) {
    throw new Error('The stage image is missing')
  }

  return image.width / natural.width
}

/**
 * Waits for a running clean up preview to finish and its image to load.
 * The mask surface has no preview, so both checks pass at once there.
 */
async function settleCleanUpPreview(driver) {
  await driver.waitFor(
    `!window.__e2e.exists('[data-clean-up-progress]')`,
    WAIT_MS,
    'the clean up preview to settle',
  )
  await driver.waitFor(
    `(() => {
      const img = document.querySelector('[data-mask-image] img')
      return img === null || (img.complete && img.naturalWidth > 0)
    })()`,
    WAIT_MS,
    'the clean up preview image',
  )
}

/**
 * Paints one dot and reads the painted centroid back from a screenshot.
 */
async function paintAndCheck(driver, label, dot) {
  const stage = await rectOf(driver, STAGE)
  const image = await rectOf(driver, IMAGE)
  const raw = visibleDot(stage, image, dot)
  // Integer CSS coordinates keep Chrome's pointer rounding out of the paint, which low zoom amplifies.
  const point = { x: Math.round(raw.x), y: Math.round(raw.y) }
  await moveTo(driver, point)
  await waitRingAt(driver, point)
  await settleCleanUpPreview(driver)
  const before = await captureClip(driver, point, 60)

  await paintDot(driver, point)

  let centroid = null

  for (let attempt = 0; attempt < 20; attempt += 1) {
    await sleep(120)
    centroid = changedCentroid(before, await captureClip(driver, point, 60))

    if (centroid !== null) {
      break
    }
  }

  await driver.captureScreenshot(`D8-${label}-paint`)

  if (centroid === null) {
    throw new Error(`${label} painted nothing at ${JSON.stringify(point)}`)
  }

  const dpr = before.scale
  const drift = Math.max(Math.abs(centroid.x - point.x * dpr), Math.abs(centroid.y - point.y * dpr))
  const imageScale = await imagePixelScale(driver, image)
  const driftCss = drift / dpr
  const driftImage = drift / (imageScale * dpr)
  // One CSS pixel covers pointer and centroid rounding, and half an image pixel covers snapping.
  const allowed = (1 + 0.5 * imageScale) * dpr

  if (drift > allowed) {
    throw new Error(
      `${label} painted ${driftCss.toFixed(2)} px (${driftImage.toFixed(2)} image px) away from the pointer: ${JSON.stringify({ point, centroid })}`,
    )
  }

  console.log(`# ${label} drift ${driftCss.toFixed(2)} px (${driftImage.toFixed(2)} image px)`)
}

async function dragBy(driver, dx, dy) {
  const stage = await rectOf(driver, STAGE)
  const from = { x: stage.x + stage.width * 0.4, y: stage.y + stage.height * 0.4 }
  const to = { x: from.x + dx, y: from.y + dy }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 6; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + (dx * step) / 6,
      y: from.y + (dy * step) / 6,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
  await sleep(180)
}

async function assertPanned(driver, before, dx, dy, label) {
  const after = await rectOf(driver, IMAGE)
  const movedX = after.x - before.x
  const movedY = after.y - before.y

  if (Math.abs(movedX - dx) > 3 || Math.abs(movedY - dy) > 3) {
    throw new Error(
      `${label} moved ${JSON.stringify({ movedX, movedY })}, wanted ${JSON.stringify({ dx, dy })}`,
    )
  }
}

async function panWithHand(driver, dx, dy) {
  const before = await rectOf(driver, IMAGE)
  await driver.mouseClick(HAND)
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(HAND)})
      return node !== null && node.getAttribute('aria-pressed') === 'true'
    })()`,
    WAIT_MS,
    'the Hand tool',
  )
  await dragBy(driver, dx, dy)
  await driver.mouseClick(BRUSH)
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(BRUSH)})
      return node !== null && node.getAttribute('aria-pressed') === 'true'
    })()`,
    WAIT_MS,
    'the Brush tool',
  )
  await assertPanned(driver, before, dx, dy, 'Hand pan')
}

async function panWithSpace(driver, dx, dy) {
  const before = await rectOf(driver, IMAGE)
  await driver.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: ' ',
    code: 'Space',
    windowsVirtualKeyCode: 32,
    nativeVirtualKeyCode: 32,
  })
  await sleep(120)
  await dragBy(driver, dx, dy)
  await driver.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: ' ',
    code: 'Space',
    windowsVirtualKeyCode: 32,
    nativeVirtualKeyCode: 32,
  })
  await sleep(120)
  await assertPanned(driver, before, dx, dy, 'Space pan')
}

async function assertCentered(driver, label) {
  const stage = await rectOf(driver, STAGE)
  const image = await rectOf(driver, IMAGE)
  const driftX = Math.abs(stage.x + stage.width / 2 - (image.x + image.width / 2))
  const driftY = Math.abs(stage.y + stage.height / 2 - (image.y + image.height / 2))

  if (driftX > 1 || driftY > 1) {
    throw new Error(`${label} is off center by ${JSON.stringify({ driftX, driftY })}`)
  }
}

async function fitToScreen(driver, label) {
  await driver.mouseClick(FIT)
  await sleep(200)
  await assertCentered(driver, label)
}

async function runSurface(context, menuLabel, label, prompt) {
  const { driver, server } = context
  const record = await openSurface(context, menuLabel, prompt)

  try {
    // Area markers sit over the stage and move whenever the painted area grows.
    await driver.evaluate(`(() => {
      const style = document.createElement('style')
      style.textContent = '[data-mask-area-brush] { display: none !important }'
      document.head.append(style)
    })()`)

    const stage = await rectOf(driver, STAGE)
    const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }

    await assertCentered(driver, `${label} open`)

    await wheelTo(driver, center, 80, 'plain')
    await paintAndCheck(driver, `${label}-80`, { fx: 0.4, fy: 0.45 })

    await wheelTo(driver, center, 400, 'pinch')
    await assertRing(driver, center, `${label}-400`)
    await paintAndCheck(driver, `${label}-400`, { fx: 0.52, fy: 0.48 })

    await wheelTo(driver, center, 25, 'plain')
    await assertRing(driver, center, `${label}-25`)
    await paintAndCheck(driver, `${label}-25`, { fx: 0.46, fy: 0.56 })

    await fitToScreen(driver, `${label} fit before pan`)
    await panWithHand(driver, 64, 42)
    await paintAndCheck(driver, `${label}-hand-pan`, { fx: 0.58, fy: 0.4 })

    await panWithSpace(driver, -48, -36)
    await paintAndCheck(driver, `${label}-space-pan`, { fx: 0.44, fy: 0.62 })

    await fitToScreen(driver, `${label} fit`)
    await driver.captureScreenshot(`D8-${label}-fit`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function maskStageFitCase(context) {
  await runSurface(context, 'Mask', 'mask', `e2e mask stage fit ${String(Date.now())}`)
}

async function cleanUpStageFitCase(context) {
  await runSurface(context, 'Clean up', 'clean-up', `e2e clean up stage fit ${String(Date.now())}`)
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskStageFitCases = [
  {
    name: 'mask/hand-pan-fit',
    run: maskStageFitCase,
  },
  {
    name: 'clean-up/hand-pan-fit',
    run: cleanUpStageFitCase,
  },
]
