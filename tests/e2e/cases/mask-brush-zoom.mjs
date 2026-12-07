import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const PINCH_FACTOR = 0.01
const CURSOR_TOLERANCE_PX = 1
const STAGE = '[data-mask-stage]'
const STAGE_ZOOM = '[data-mask-stage] > div'
const IMAGE = '[data-mask-image]'
const MASK = '[data-mask-canvas] canvas[aria-label="Mask canvas"]'
const CURSOR = '[data-mask-brush-cursor]'
// The data-mask-signature hash samples every 256th byte, so a small dot can
// leave it unchanged. Count the painted alpha pixels instead.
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

async function failPreview(driver) {
  await driver.evaluate(`(() => {
    const realFetch = window.fetch
    window.__e2eRealFetch = realFetch
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes('/api/tools/clean-up/preview')) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Preview skipped in the e2e' }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          }),
        )
      }
      return realFetch(input, init)
    }
  })()`)
}

async function restoreFetch(driver) {
  await driver.evaluate(`(() => {
    if (window.__e2eRealFetch) window.fetch = window.__e2eRealFetch
    delete window.__e2eRealFetch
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

function visibleDot(stage, image) {
  const left = Math.max(stage.x, image.x)
  const top = Math.max(stage.y, image.y)
  const right = Math.min(stage.x + stage.width, image.x + image.width)
  const bottom = Math.min(stage.y + stage.height, image.y + image.height)

  return {
    x: left + (right - left) * 0.62,
    y: top + (bottom - top) * 0.58,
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

async function maskCentroid(driver) {
  return driver.evaluate(`(() => {
    const canvas = document.querySelector(${JSON.stringify(MASK)})
    if (canvas === null) return null
    const context = canvas.getContext('2d')
    const frame = context.getImageData(0, 0, canvas.width, canvas.height)
    let total = 0
    let x = 0
    let y = 0

    for (let row = 0; row < canvas.height; row += 1) {
      for (let column = 0; column < canvas.width; column += 1) {
        const alpha = frame.data[(row * canvas.width + column) * 4 + 3]
        if (alpha === 0) continue
        total += alpha
        x += column * alpha
        y += row * alpha
      }
    }

    if (total === 0) return null

    return { x: x / total, y: y / total, width: canvas.width, height: canvas.height }
  })()`)
}

async function undoDot(driver, count) {
  await driver.mouseClick('[aria-label="Undo"]')
  await waitMaskCount(driver, count, 'the undone mask')
}

async function measureAt(context, scale, label) {
  const { driver } = context
  const stage = await rectOf(driver, STAGE)
  const image = await rectOf(driver, IMAGE)
  const point = visibleDot(stage, image)
  const count = await maskCount(driver)

  await paintDot(driver, point)

  await driver.waitFor(`(${MASK_COUNT}) !== ${String(count)}`, WAIT_MS, 'the painted mask')

  const cursor = await rectOf(driver, CURSOR)
  const cursorCenter = { x: cursor.x + cursor.width / 2, y: cursor.y + cursor.height / 2 }
  const cursorDrift = Math.max(
    Math.abs(cursorCenter.x - point.x),
    Math.abs(cursorCenter.y - point.y),
  )

  if (cursorDrift > CURSOR_TOLERANCE_PX) {
    throw new Error(
      `${label} brush cursor is ${String(cursorDrift)} px from the pointer: ${JSON.stringify({ cursorCenter, point })}`,
    )
  }

  const centroid = await maskCentroid(driver)

  if (centroid === null) {
    throw new Error(`${label} painted no mask pixels`)
  }

  const expected = {
    x: ((point.x - image.x) / image.width) * centroid.width,
    y: ((point.y - image.y) / image.height) * centroid.height,
  }
  const tolerance = 3 * Math.max(1, scale)
  const drift = Math.max(Math.abs(centroid.x - expected.x), Math.abs(centroid.y - expected.y))

  if (drift > tolerance) {
    throw new Error(
      `${label} painted ${String(drift)} image px away at ${String(scale * 100)}%: ${JSON.stringify({ centroid, expected, point, image })}`,
    )
  }

  console.log(`# mask dot at ${label} ${JSON.stringify({ drift, expected, centroid })}`)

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
    await measureAt(context, 1, 'fit')
    await setZoom(driver, 1, 0.8)
    await measureAt(context, 0.8, 'zoom-out')
    await setZoom(driver, 0.8, 1)
    await measureAt(context, 1, 'fit-again')
    await setZoom(driver, 1, 2.01)
    await measureAt(context, 2.01, 'zoom-in')
    await panStage(driver, 64, 42)
    await measureAt(context, 2.01, 'panned')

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
    await failPreview(driver)
    await measureAt(context, 1, 'clean-up fit')
    await setZoom(driver, 1, 0.8)
    await measureAt(context, 0.8, 'clean-up zoom-out')
    await setZoom(driver, 0.8, 1)
    await setZoom(driver, 1, 2.01)
    await measureAt(context, 2.01, 'clean-up zoom-in')
    await panStage(driver, 64, 42)
    await measureAt(context, 2.01, 'clean-up panned')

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
