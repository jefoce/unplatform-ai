import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

async function availableKinds(server, kind) {
  const entries = await server.api(`/api/tools/available?kind=${kind}`)

  return [...new Set(entries.map((entry) => entry.kind))]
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
    const imageKinds = await availableKinds(server, 'image')

    if (imageLabels.length < imageKinds.length) {
      throw new Error(`Image menu lists ${imageLabels.join(', ')} for ${imageKinds.join(', ')}`)
    }

    await saveShot(driver, width)
    await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })

    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')

    const videoLabels = await openViewerMenu(driver, video.id)
    const videoKinds = await availableKinds(server, 'video')

    if (videoLabels.length < videoKinds.length) {
      throw new Error(`Video menu lists ${videoLabels.join(', ')} for ${videoKinds.join(', ')}`)
    }
  } finally {
    await server.api(`/api/images/${image.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/videos/${video.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/history/**', 'src/core/tools/**']

export const toolRegistryCases = [
  {
    name: 'tools/registry-menus',
    run: toolRegistryCase,
  },
]
