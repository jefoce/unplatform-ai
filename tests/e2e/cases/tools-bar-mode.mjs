import { gotoTab, openApp, pickerTab, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(recordId) {
  return `#history-item-${recordId}`
}

async function clickModelRow(driver, toolKind) {
  await driver.waitFor(`window.__e2e.exists('[data-model-chip]')`, WAIT_MS, 'the image model chip')
  await driver.click('[data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="${toolKind}"]')`,
    WAIT_MS,
    `the ${toolKind} tool row`,
  )
  await driver.click(`[data-tool-picker-row="${toolKind}"]`)
}

async function imageBarCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e bar image ${String(Date.now())}`)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await clickModelRow(driver, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image tool bar',
    )

    await driver.click('[data-tool-bar-input]')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[aria-label^="Use "]').length > 0`,
      WAIT_MS,
      'the image generation tile',
    )
    await driver.evaluate(`document.querySelector('[aria-label^="Use "]').click()`)
    await driver.waitFor(
      `(() => {
        const bar = document.querySelector('[data-tool-mode="upscale"]')
        const primary = bar === null ? null : bar.querySelector('[data-tool-bar-primary]')
        return primary !== null && primary.disabled === false && primary.innerText.trim() === 'Upscale'
      })()`,
      WAIT_MS,
      'the enabled Upscale run button',
    )

    const price = await driver.evaluate(
      `document.querySelector('[data-tool-mode="upscale"]').innerText.includes('$')`,
    )

    if (price) {
      throw new Error('The image tool bar shows a price')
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
        return panel !== null && panel.className.includes('flex-wrap') && primary !== null && primary.innerText.trim() === 'Generate'
      })()`,
      WAIT_MS,
      'the bar upscale panel with a Generate verb',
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
