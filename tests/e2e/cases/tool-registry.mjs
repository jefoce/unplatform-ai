import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

/**
 * Menu verb for every role the tools API reports.
 * Segment paints the mask row and inpaint applies it.
 */
const ROLE_LABELS = {
  upscale: 'Upscale',
  upscale_video: 'Upscale',
  remove_background: 'Remove background',
  remove_background_video: 'Remove background',
  clean_up: 'Clean up',
  restore: 'Restore',
  restore_video: 'Restore',
  blur_background: 'Blur background',
  smooth_motion: 'Smooth motion',
  depth_map: 'Depth map',
  depth_map_video: 'Depth map',
  segment: 'Mask',
  mask_apply: 'Mask',
  inpaint: 'Mask',
}

/**
 * Tool rows that run without an available engine entry.
 */
const LOCAL_LABELS = {
  image: ['Blur background', 'Clean up', 'Grade', 'Mask'],
  video: ['Restore', 'Grade', 'Voice, music, effects'],
}

async function availableLabels(server, kind) {
  const entries = await server.api(`/api/tools/available?kind=${kind}`)
  const labels = entries.map((entry) => {
    const label = ROLE_LABELS[entry.role]

    if (label === undefined) {
      throw new Error(`The tools API reported an unknown role: ${entry.role}`)
    }

    return label
  })

  return [...new Set(labels)]
}

function sameLabelSet(expected, actual) {
  const left = [...new Set(expected)].sort()
  const right = [...new Set(actual)].sort()

  if (left.join('\n') !== right.join('\n')) {
    return false
  }

  return true
}

async function openViewerMenu(driver, outputId) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(outputId))})`,
    WAIT_MS,
    'the seeded tile',
  )
  await driver.click(`${tileOf(outputId)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  return driver.evaluate(`window.__e2e.all('[data-tools-menu] [role="menuitem"]').map((node) => {
    return node.innerText.trim()
  })`)
}

async function saveShot(driver, viewport) {
  await driver.setViewport(viewport, 900, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 viewport')
  console.log(
    `# screenshot ${await driver.captureScreenshot(`tools-registry-${String(viewport)}`)}`,
  )
  await driver.send('Emulation.clearDeviceMetricsOverride')
}

/**
 * Every menu lists exactly the tools /api/tools/available reports.
 */
async function toolRegistryCase(context) {
  const { driver, server, width } = context
  const image = await seedImage(server, `e2e tool registry ${String(Date.now())}`)
  const video = await seedVideo(server, `e2e tool registry video ${String(Date.now())}`)
  const imageOutput = image.outputs.find((entry) => entry.status === 'saved')
  // A video record exposes a single `output`, and its tile is keyed by the record id.
  const videoOutput = video.output

  if (imageOutput === undefined || videoOutput === undefined) {
    throw new Error('The seeded items have no saved outputs')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    const imageLabels = await openViewerMenu(driver, imageOutput.id)
    const imageReported = await availableLabels(server, 'image')
    const imageExpected = [...imageReported, ...LOCAL_LABELS.image]

    if (!sameLabelSet(imageExpected, imageLabels)) {
      throw new Error(`Image menu lists ${imageLabels.join(', ')} for ${imageExpected.join(', ')}`)
    }

    await saveShot(driver, width)
    await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })

    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')

    const videoLabels = await openViewerMenu(driver, video.id)
    const videoReported = await availableLabels(server, 'video')
    const videoExpected = [...videoReported, ...LOCAL_LABELS.video]

    if (!sameLabelSet(videoExpected, videoLabels)) {
      throw new Error(`Video menu lists ${videoLabels.join(', ')} for ${videoExpected.join(', ')}`)
    }
  } finally {
    await server.api(`/api/images/${image.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/videos/${video.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/history/**', 'src/core/tools/**']

export const toolRegistryCases = [
  {
    name: 'tools/registry-menus',
    run: toolRegistryCase,
  },
]
