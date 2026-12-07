import fs from 'node:fs/promises'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installBuiltinModel, seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const SHOT_PATH = '/Volumes/ram/sandbox-tmp/r29-history-G.png'

async function selectRecords(driver, prompts) {
  const clicked = await driver.evaluate(`(() => {
    const prompts = ${JSON.stringify(prompts)}
    let count = 0
    for (const prompt of prompts) {
      const box = window.__e2e.all('[role="checkbox"]').find((node) => (node.getAttribute('aria-label') ?? '').includes(prompt))
      if (box === undefined) continue
      box.click()
      count += 1
    }
    return count
  })()`)

  if (clicked !== prompts.length) {
    throw new Error(`Selected ${String(clicked)} of ${String(prompts.length)} records`)
  }

  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(`${String(prompts.length)} selected`)})`,
    10_000,
    'the selection count',
  )
}

async function waitForSeededRecords(driver, prompts) {
  await driver.waitFor(
    `(() => {
      const boxes = window.__e2e.all('[role="checkbox"]')
      return ${JSON.stringify(prompts)}.every((prompt) => {
        return boxes.some((node) => (node.getAttribute('aria-label') ?? '').includes(prompt))
      })
    })()`,
    WAIT_MS,
    'the seeded images',
  )
}

async function clickToolbarButton(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[role="toolbar"] button').find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} action in the selection bar`)
  }
}

async function pickUpscaleTarget(driver) {
  await driver.click('[data-upscale-popover] [aria-label="Upscale model"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-option]')`,
    WAIT_MS,
    'the upscale model list',
  )
  await driver.evaluate(`(() => {
    const row = window.__e2e.all('[data-model-option]')[0]
    if (row === undefined) return false
    row.click()
    return true
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover] [role="radio"]')`,
    WAIT_MS,
    'the upscale targets',
  )
  await driver.evaluate(`(() => {
    const radio = window.__e2e.all('[data-upscale-popover] [role="radio"]').find((node) => node.innerText.trim().startsWith('2x'))
    if (radio === undefined) return false
    radio.click()
    return true
  })()`)
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[data-upscale-run]')[0]
      return button !== undefined && !button.disabled
    })()`,
    WAIT_MS,
    'the upscale run button',
  )
}

async function captureDpr2(driver, width, height) {
  await driver.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: false,
  })
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')

  const shot = await driver.send('Page.captureScreenshot', { format: 'png' })
  await fs.writeFile(SHOT_PATH, Buffer.from(shot.data, 'base64'))

  console.log(`# screenshot ${SHOT_PATH}`)
}

async function upscaleClosesBar(context) {
  const { driver, server, width, height } = context
  const stamp = String(Date.now())
  const prompts = [`e2e upscale close ${stamp} a`, `e2e upscale close ${stamp} b`]
  const records = []

  try {
    for (const prompt of prompts) {
      records.push(await seedImage(server, prompt))
    }

    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await waitForSeededRecords(driver, prompts)

    await selectRecords(driver, prompts)
    await clickToolbarButton(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel',
    )

    await driver.click('[data-tool-cancel]')
    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel to close on cancel',
    )
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(`${String(prompts.length)} selected`)})`,
      WAIT_MS,
      'the selection to survive a cancel',
    )

    await clickToolbarButton(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel again',
    )
    await pickUpscaleTarget(driver)

    await driver.click('[data-upscale-run]')
    await driver.waitFor(
      `(() => {
        const toolbar = document.querySelector('[role="toolbar"]')
        const isInert = toolbar === null || toolbar.inert === true
        const checked = window.__e2e.all('[role="checkbox"][aria-checked="true"]').length
        return isInert && checked === 0
      })()`,
      WAIT_MS,
      'the bar to close and the selection to clear on run',
    )

    await captureDpr2(driver, width, height)

    console.log('upscale confirm closed the bar and cleared the selection')
  } finally {
    for (const record of records) {
      await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => {
        return null
      })
    }
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/selection/**', 'src/features/tools/panels/**']

export const selectionUpscaleCloseCases = [
  {
    name: 'selection/upscale-closes-bar',
    run: upscaleClosesBar,
  },
]
