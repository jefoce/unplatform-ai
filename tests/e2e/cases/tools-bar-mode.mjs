import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(recordId) {
  return `#history-item-${recordId}`
}

async function imageBarCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e bar image ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the image tile',
    )
    await driver.click(`${tileOf(output.id)} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await driver.evaluate(`(() => {
      const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
      item.click()
    })()`)
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the image upscale panel',
    )

    const panel = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-upscale-popover]')
      const primary = root.querySelector('[data-upscale-run]')
      return {
        isPanel: !root.className.includes('flex-wrap'),
        label: primary === null ? null : primary.innerText.trim(),
        toolName: root.getAttribute('aria-label'),
        hasPrice: root.innerText.includes('$'),
      }
    })()`)

    if (
      !panel.isPanel ||
      panel.label !== 'GENERATE' ||
      panel.toolName !== 'Upscale' ||
      panel.hasPrice
    ) {
      throw new Error(`The image tool panel is wrong: ${JSON.stringify(panel)}`)
    }

    console.log(`# screenshot ${await driver.captureScreenshot('bar-mode-image')}`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function openVideoStage(context, record) {
  const { driver } = context
  const tile = tileOf(record.id)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Tools"]')`,
    WAIT_MS,
    'the video Tools pill',
  )
}

async function chooseVideoTool(driver, label) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
  await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    item.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the video upscale panel',
  )
}

async function videoBarCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e bar video ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openVideoStage(context, record)
    await chooseVideoTool(driver, 'Upscale')
    await driver.waitFor(
      `(() => {
        const panel = document.querySelector('[data-upscale-popover]')
        const primary = panel === null ? null : panel.querySelector('[data-upscale-run]')
        return panel !== null && !panel.className.includes('flex-wrap') && primary !== null && primary.innerText.trim() === 'GENERATE'
      })()`,
      WAIT_MS,
      'the vertical upscale panel with the Generate action',
    )

    const price = await driver.evaluate(
      `document.querySelector('[data-upscale-popover]').innerText.includes('$')`,
    )

    if (price) {
      throw new Error('The video tool bar shows a price')
    }

    console.log(`# screenshot ${await driver.captureScreenshot('bar-mode-video')}`)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/image-generator/**']

export const barModeCases = [
  {
    name: 'tools/bar-mode-image',
    run: imageBarCase,
  },
  {
    name: 'tools/bar-mode-video',
    run: videoBarCase,
  },
]
