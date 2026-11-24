import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const PINCH_FACTOR = 0.01
const SCALES = [0.8, 1, 1.01, 3]
const CLIP_TOLERANCE = 0.5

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

async function clipAndImage(driver, clip, image) {
  const clipRect = await driver.evaluate(rectScript(clip))
  const imageRect = await driver.evaluate(rectScript(image))

  if (clipRect === null || imageRect === null) {
    throw new Error(`Missing ${clip} or ${image}`)
  }

  return { clip: clipRect, image: imageRect }
}

async function zoomTo(driver, selector, center, fromScale, toScale) {
  await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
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

  await new Promise((resolve) => {
    setTimeout(resolve, 250)
  })
}

function checkClipSteps(label, steps) {
  const first = steps[0].clip

  for (const step of steps) {
    const drift = Math.max(
      Math.abs(step.clip.x - first.x),
      Math.abs(step.clip.y - first.y),
      Math.abs(step.clip.width - first.width),
      Math.abs(step.clip.height - first.height),
    )

    if (drift > CLIP_TOLERANCE) {
      throw new Error(
        `${label} clip moved by ${String(drift)} px at ${String(step.scale)}: ${JSON.stringify(steps)}`,
      )
    }
  }
}

async function measureSteps(driver, selector, center, clip, image) {
  const steps = []
  let scale = 0.8

  for (const next of SCALES) {
    if (next !== scale) {
      await zoomTo(driver, selector, center, scale, next)
      scale = next
    }

    const measured = await clipAndImage(driver, clip, image)
    steps.push({ scale: next, ...measured })
  }

  return steps
}

async function openViewer(context, prompt) {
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

  return record
}

async function previewClip(context) {
  const { driver, server } = context
  const record = await openViewer(context, `e2e preview clip ${String(Date.now())}`)

  try {
    const center = await driver.evaluate(rectScript('[data-zoom-layer]'))
    await zoomTo(
      driver,
      '[data-zoom-layer]',
      { x: center.x + center.width / 2, y: center.y + center.height / 2 },
      1,
      0.8,
    )
    const steps = await measureSteps(
      driver,
      '[data-zoom-layer]',
      { x: center.x + center.width / 2, y: center.y + center.height / 2 },
      '[data-zoom-layer]',
      '[data-zoom-content] img',
    )

    checkClipSteps('preview', steps)
    console.log(`# preview clip ${JSON.stringify(steps)}`)

    return steps
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function maskClip(context) {
  const { driver, server } = context
  const record = await openViewer(context, `e2e mask clip ${String(Date.now())}`)

  try {
    await driver.evaluate(`document.querySelector('[aria-label="Tools"]')?.click()`)
    await driver.waitFor(
      `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask')`,
      WAIT_MS,
      'the mask tool item',
    )
    await driver.evaluate(`(() => {
      const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Mask')
      if (item !== undefined) item.click()
    })()`)
    await driver.waitFor(`window.__e2e.exists('[data-mask-stage]')`, WAIT_MS, 'the mask stage')

    const center = await driver.evaluate(rectScript('[data-mask-stage]'))
    await zoomTo(
      driver,
      '[data-mask-stage] > div',
      { x: center.x + center.width / 2, y: center.y + center.height / 2 },
      1,
      0.8,
    )
    const steps = await measureSteps(
      driver,
      '[data-mask-stage] > div',
      { x: center.x + center.width / 2, y: center.y + center.height / 2 },
      '[data-mask-stage]',
      '[data-mask-image]',
    )

    checkClipSteps('mask', steps)
    console.log(`# mask clip ${JSON.stringify(steps)}`)
    await driver.captureScreenshot('D6-zoom')

    return steps
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const zoomClipCases = [
  { name: 'preview/zoom-clip', run: previewClip },
  { name: 'mask/zoom-clip', run: maskClip },
]
