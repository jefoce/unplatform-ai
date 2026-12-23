import { confirmDialog, gotoTab, openApp, setPrompt } from '../lib/dom.mjs'
import { assertFullyHittable } from '../lib/hit-test.mjs'

const TOLERANCE = 1
const VISIBLE_MAIN = 'main[data-landmark="studio-main"]:not([hidden])'
const TOAST = '[data-sonner-toaster] [data-sonner-toast]'

const READ_CONTROLS = `(() => {
  const clusters = [...document.querySelectorAll('[data-history-controls]')]
  const cluster = clusters.find((node) => node.getBoundingClientRect().width > 0) ?? null
  if (cluster === null) return null
  const rect = cluster.getBoundingClientRect()
  const heights = [...cluster.querySelectorAll('button, [role="tab"]')]
    .filter((node) => node.getBoundingClientRect().width > 0)
    .map((node) => Math.round(node.getBoundingClientRect().height * 100) / 100)
  return {
    right: Math.round(rect.right * 100) / 100,
    height: Math.round(rect.height * 100) / 100,
    heights,
    innerWidth: window.innerWidth,
  }
})()`

async function readControls(driver) {
  return driver.evaluate(READ_CONTROLS)
}

function assertControls(name, reading) {
  if (reading === null) {
    throw new Error(`The ${name} toolbar is missing`)
  }

  const spread = Math.max(...reading.heights) - Math.min(...reading.heights)

  if (spread > TOLERANCE) {
    throw new Error(
      `The ${name} controls differ by ${String(spread)}px: ${JSON.stringify(reading.heights)}`,
    )
  }
}

async function waitForToolbar(driver, label) {
  await gotoTab(driver, label)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`${VISIBLE_MAIN} [data-history-controls]`)})`,
    15_000,
    `the ${label} toolbar`,
  )
}

async function assertTopBarHittable(driver, rootSelector, label) {
  const selector = `${rootSelector} button, ${rootSelector} [role="tab"], ${rootSelector} [role="slider"]`
  const count = await driver.evaluate(`(() => {
    return [...document.querySelectorAll(${JSON.stringify(selector)})].filter((node) => {
      return node.getClientRects().length > 0
    }).length
  })()`)

  if (count === 0) {
    throw new Error(`${label}: no top bar controls found`)
  }

  for (let index = 0; index < count; index += 1) {
    await assertFullyHittable(driver, selector, {
      index,
      label: `${label} top bar control ${String(index)}`,
    })
  }
}

async function toolbarRects(context) {
  const { driver, width } = context

  await openApp(context)
  await waitForToolbar(driver, 'Video')
  await assertTopBarHittable(driver, `${VISIBLE_MAIN} [data-landmark="history-toolbar"]`, 'Video')
  const video = await readControls(driver)

  await waitForToolbar(driver, 'Image')
  await assertTopBarHittable(driver, `${VISIBLE_MAIN} [data-landmark="workspace-island"]`, 'Image')
  const image = await readControls(driver)

  assertControls('video', video)
  assertControls('image', image)

  const delta = Math.abs(video.right - image.right)

  if (delta > TOLERANCE) {
    throw new Error(
      `Toolbar right edges differ by ${String(delta)}px: video ${String(video.right)}, image ${String(image.right)}`,
    )
  }

  if (Math.abs(video.height - image.height) > TOLERANCE) {
    throw new Error(
      `Toolbar heights differ: video ${String(video.height)}, image ${String(image.height)}`,
    )
  }

  console.log(`# toolbar-rects ${JSON.stringify({ width, video, image })}`)
  await driver.captureScreenshot(`toolbar-align-${String(width)}`)
}

async function readToastAnchor(driver) {
  return driver.evaluate(`(() => {
    const clusters = [...document.querySelectorAll('[data-history-controls]')]
    const cluster = clusters.find((node) => node.getBoundingClientRect().width > 0) ?? null
    const toast = document.querySelector(${JSON.stringify(TOAST)})
    if (cluster === null || toast === null) return null
    const clusterRect = cluster.getBoundingClientRect()
    const toastRect = toast.getBoundingClientRect()
    return {
      controlRight: Math.round(clusterRect.right * 100) / 100,
      toastRight: Math.round(toastRect.right * 100) / 100,
      offset: getComputedStyle(document.documentElement).getPropertyValue('--toast-right').trim(),
      innerWidth: window.innerWidth,
    }
  })()`)
}

async function assertToastAnchor(context, label) {
  const { driver, width } = context

  await openApp(context)
  await waitForToolbar(driver, label)
  await setPrompt(driver, `toast anchor ${label}`)
  await driver.click(`${VISIBLE_MAIN} [data-clear-draft]`)
  await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(TOAST)})`, 15_000, 'the toast')

  await new Promise((resolve) => {
    setTimeout(resolve, 500)
  })

  const reading = await readToastAnchor(driver)

  if (reading === null) {
    throw new Error('The toolbar cluster or the toast is missing')
  }

  const expected = reading.innerWidth - reading.controlRight
  const delta = Math.abs(reading.toastRight - reading.controlRight)

  console.log(`# toolbar-toast ${JSON.stringify({ width, label, ...reading, expected, delta })}`)
  await driver.captureScreenshot(`toolbar-toast-${label}-${String(width)}`)

  if (Math.abs(expected - Number.parseFloat(reading.offset)) > TOLERANCE) {
    throw new Error(`--toast-right is ${reading.offset}, expected ${String(expected)}px`)
  }

  if (delta > TOLERANCE) {
    throw new Error(
      `The ${label} toast right edge is ${String(reading.toastRight)}px, the toolbar right edge is ${String(reading.controlRight)}px`,
    )
  }
}

async function toastVideo(context) {
  await assertToastAnchor(context, 'Video')
}

async function toastImage(context) {
  await assertToastAnchor(context, 'Image')
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/list/**',
  'src/features/workspace/**',
  'src/app/layout.tsx',
  'src/ui/**',
]

export const toolbarAlignCases = [
  {
    name: 'toolbar/rects',
    run: toolbarRects,
  },
  {
    name: 'toolbar/toast-video',
    run: toastVideo,
  },
  {
    name: 'toolbar/toast-image',
    run: toastImage,
  },
]
