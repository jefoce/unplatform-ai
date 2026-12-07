import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const PINCH_FACTOR = 0.01
const STAGE = '[data-mask-stage]'
const STAGE_ZOOM = '[data-mask-stage] > div'
const IMAGE = '[data-mask-image]'
const MASK = '[data-mask-canvas] canvas[aria-label="Mask canvas"]'
const AREA_BADGE = '[data-mask-area-brush]'
const FAKE_MASK_ID = '00000000-0000-4000-8000-000000000000'
const MASK_UPLOAD_PATH = '/api/masks/upload'
const PREVIEW_PATH = '/api/tools/clean-up/preview'

// The display canvas is cleared by the preview and by zoom, so count the
// committed mask only for the clean up undo check.
const MASK_COUNT = `(() => {
  const canvas = document.querySelector(${JSON.stringify(MASK)})
  if (canvas === null) return -1
  const context = canvas.getContext('2d')
  const frame = context.getImageData(0, 0, canvas.width, canvas.height)
  let count = 0

  for (let index = 3; index < frame.data.length; index += 4) {
    if (frame.data[index] !== 0) count += 1
  }

  return count
})()`

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function deltaTo(fromScale, toScale) {
  return -Math.log(toScale / fromScale) / PINCH_FACTOR
}

function rectScript(selector) {
  return `(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`
}

async function rectOf(driver, selector) {
  const rect = await driver.evaluate(rectScript(selector))

  if (rect === null) {
    throw new Error(`Missing ${selector}`)
  }

  return rect
}

async function openEditor(context, label, prompt) {
  const { driver, server } = context
  const record = await seedImage(server, prompt)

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
  await driver.evaluate(`document.querySelector('[aria-label="Tools"]')?.click()`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    WAIT_MS,
    `the ${label} tool item`,
  )
  await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item !== undefined) item.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(STAGE)})`,
    WAIT_MS,
    `the ${label} stage`,
  )
  await driver.mouseClick('[aria-label="Brush"]')

  return record
}

/**
 * Captures the mask PNG the clean up editor uploads, and fails the preview
 * so no model runs. The mask body is the committed mask for the stroke.
 */
async function installMaskCapture(driver) {
  await driver.evaluate(`(() => {
    const realFetch = window.fetch
    window.__e2eRealFetch = realFetch
    window.__maskCapture = null
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes(${JSON.stringify(MASK_UPLOAD_PATH)})) {
        const body = init?.body
        if (body instanceof Blob) {
          const reader = new FileReader()
          reader.onload = () => {
            window.__maskCapture = String(reader.result)
          }
          reader.readAsDataURL(body)
        }
        return new Response(JSON.stringify({ id: ${JSON.stringify(FAKE_MASK_ID)} }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.includes(${JSON.stringify(PREVIEW_PATH)})) {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null
        if (typeof body?.mask === 'string') {
          window.__maskCapture = body.mask
        }
        return new Response(JSON.stringify({ error: 'Preview skipped in the e2e' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        })
      }
      return realFetch(input, init)
    }
  })()`)
}

async function restoreFetch(driver) {
  await driver.evaluate(`(() => {
    if (window.__e2eRealFetch) window.fetch = window.__e2eRealFetch
    delete window.__e2eRealFetch
    delete window.__maskCapture
  })()`)
}

async function setZoom(driver, fromScale, toScale) {
  const stage = await rectOf(driver, STAGE)
  const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }

  await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(STAGE_ZOOM)})
    if (node === null) return
    node.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: ${String(deltaTo(fromScale, toScale))},
        ctrlKey: true,
        clientX: ${String(center.x)},
        clientY: ${String(center.y)},
        bubbles: true,
        cancelable: true,
      }),
    )
  })()`)

  await sleep(250)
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

async function paintDot(driver, point) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: point.x,
    y: point.y,
  })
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
  await sleep(120)
}

async function maskCount(driver) {
  return driver.evaluate(MASK_COUNT)
}

async function waitMaskCount(driver, expected, label) {
  await driver.waitFor(`(${MASK_COUNT}) === ${String(expected)}`, WAIT_MS, label)
}

async function maskSize(driver) {
  return driver.evaluate(`(() => {
    const canvas = document.querySelector(${JSON.stringify(MASK)})
    if (canvas === null) return null
    return { width: canvas.width, height: canvas.height }
  })()`)
}

async function badgeCentroid(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(AREA_BADGE)})
    if (node === null) return null
    const x = Number.parseFloat(node.style.left)
    const y = Number.parseFloat(node.style.top)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return { fx: x / 100, fy: y / 100 }
  })()`)
}

async function waitBadge(driver, baseline) {
  const previous = JSON.stringify(baseline)

  await driver.waitFor(
    `(() => {
    const node = document.querySelector(${JSON.stringify(AREA_BADGE)})
    if (node === null) return false
    const x = Number.parseFloat(node.style.left)
    const y = Number.parseFloat(node.style.top)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false
    return JSON.stringify({ fx: x / 100, fy: y / 100 }) !== ${JSON.stringify(previous)}
  })()`,
    WAIT_MS,
    'the painted area',
  )

  const centroid = await badgeCentroid(driver)

  if (centroid === null) {
    throw new Error('The painted area has no centroid')
  }

  return centroid
}

async function capturedCentroid(driver) {
  return driver.evaluate(`(() => new Promise((resolve) => {
    const source = window.__maskCapture
    if (typeof source !== 'string') {
      resolve(null)
      return
    }
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let total = 0
      let x = 0
      let y = 0

      for (let index = 0; index < data.length; index += 4) {
        const value = data[index]
        if (value === 0) continue
        const pixel = index / 4
        total += value
        x += (pixel % canvas.width) * value
        y += Math.floor(pixel / canvas.width) * value
      }

      if (total === 0) {
        resolve(null)
        return
      }

      resolve({ x: x / total, y: y / total, width: canvas.width, height: canvas.height })
    }
    image.onerror = () => {
      resolve(null)
    }
    image.src = source
  }))()`)
}

async function waitCapture(driver) {
  await driver.waitFor(`typeof window.__maskCapture === 'string'`, WAIT_MS, 'the uploaded mask')

  return capturedCentroid(driver)
}

async function dispatchUndo(driver) {
  await driver.evaluate(`(() => {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'z',
        code: 'KeyZ',
        metaKey: true,
        bubbles: true,
        cancelable: true,
      }),
    )
  })()`)
}

async function undoDot(driver, count) {
  await dispatchUndo(driver)
  await waitMaskCount(driver, count, 'the undone mask')
}

function assertDot(params) {
  const { label, scale, point, image, centroid, size } = params
  const expected = {
    x: ((point.x - image.x) / image.width) * size.width,
    y: ((point.y - image.y) / image.height) * size.height,
  }
  const tolerance = 3 * Math.max(1, scale)
  const drift = Math.max(Math.abs(centroid.x - expected.x), Math.abs(centroid.y - expected.y))

  if (drift > tolerance) {
    throw new Error(
      `${label} painted ${String(drift)} image px away at ${String(scale * 100)}%: ${JSON.stringify({ centroid, expected, point, image })}`,
    )
  }

  console.log(`# mask dot at ${label} ${JSON.stringify({ drift, expected, centroid })}`)
}

async function measureBadge(context, scale, label, dot) {
  const { driver } = context
  const stage = await rectOf(driver, STAGE)
  const image = await rectOf(driver, IMAGE)
  const point = visibleDot(stage, image, dot)
  const size = await maskSize(driver)
  const baseline = await badgeCentroid(driver)
  const count = await maskCount(driver)

  if (size === null) {
    throw new Error(`${label} has no mask canvas`)
  }

  await paintDot(driver, point)

  const badge = await waitBadge(driver, baseline)
  const centroid = { x: badge.fx * size.width, y: badge.fy * size.height }

  assertDot({ label, scale, point, image, centroid, size })

  await undoDot(driver, count)
}

async function measureCaptured(context, scale, label, dot) {
  const { driver } = context
  const stage = await rectOf(driver, STAGE)
  const image = await rectOf(driver, IMAGE)
  const point = visibleDot(stage, image, dot)
  const count = await maskCount(driver)

  await driver.evaluate(`window.__maskCapture = null`)
  await paintDot(driver, point)

  const centroid = await waitCapture(driver)

  if (centroid === null) {
    throw new Error(`${label} uploaded no mask`)
  }

  assertDot({ label, scale, point, image, centroid, size: centroid })

  await undoDot(driver, count)
}

async function panStage(driver, dx, dy) {
  const stage = await rectOf(driver, STAGE)
  const from = { x: stage.x + stage.width * 0.4, y: stage.y + stage.height * 0.4 }
  const to = { x: from.x + dx, y: from.y + dy }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'middle',
    buttons: 4,
    clickCount: 1,
  })

  for (let step = 1; step <= 6; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + (dx * step) / 6,
      y: from.y + (dy * step) / 6,
      button: 'middle',
      buttons: 4,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'middle',
    buttons: 0,
    clickCount: 1,
  })
  await sleep(150)
}

async function maskBrushZoomCase(context) {
  const { driver, server } = context
  const record = await openEditor(context, 'Mask', `e2e mask brush zoom ${String(Date.now())}`)

  try {
    await measureBadge(context, 1, 'fit', { fx: 0.38, fy: 0.42 })
    await setZoom(driver, 1, 0.8)
    await measureBadge(context, 0.8, 'zoom-out', { fx: 0.62, fy: 0.58 })
    await setZoom(driver, 0.8, 1)
    await measureBadge(context, 1, 'fit-again', { fx: 0.52, fy: 0.48 })
    await setZoom(driver, 1, 2.01)
    await measureBadge(context, 2.01, 'zoom-in', { fx: 0.44, fy: 0.64 })
    await panStage(driver, 64, 42)
    await measureBadge(context, 2.01, 'panned', { fx: 0.58, fy: 0.36 })

    await driver.captureScreenshot('D7-mask-brush-zoom')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function cleanUpBrushZoomCase(context) {
  const { driver, server } = context
  const record = await openEditor(
    context,
    'Clean up',
    `e2e clean up brush zoom ${String(Date.now())}`,
  )

  try {
    await installMaskCapture(driver)
    await measureCaptured(context, 1, 'clean-up fit', { fx: 0.38, fy: 0.42 })
    await setZoom(driver, 1, 0.8)
    await measureCaptured(context, 0.8, 'clean-up zoom-out', { fx: 0.62, fy: 0.58 })
    await setZoom(driver, 0.8, 1)
    await setZoom(driver, 1, 2.01)
    await measureCaptured(context, 2.01, 'clean-up zoom-in', { fx: 0.44, fy: 0.64 })
    await panStage(driver, 64, 42)
    await measureCaptured(context, 2.01, 'clean-up panned', { fx: 0.58, fy: 0.36 })

    await driver.captureScreenshot('D7-clean-up-brush-zoom')
  } finally {
    await restoreFetch(driver).catch(() => null)
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskBrushZoomCases = [
  {
    name: 'mask/brush-zoom',
    run: maskBrushZoomCase,
  },
  {
    name: 'clean-up/brush-zoom',
    run: cleanUpBrushZoomCase,
  },
]
