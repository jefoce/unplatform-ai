import fsSync from 'node:fs'
import path from 'node:path'

import {
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setView,
  waitForLabel,
  waitPicker,
} from '../lib/dom.mjs'
import { TEMP_BASE } from '../lib/cdp.mjs'
import { seedCoverVersion, seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 60_000
const AT_ONCE_MS = 3_000
const POLL_MS = 250
const CANVAS = '[data-mask-canvas]'
const EDITOR = '[data-clean-up-editor]'
const SUBMIT = '[data-clean-up-submit]'

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function missingModelEnv() {
  const modelsDir = fsSync.mkdtempSync(path.join(TEMP_BASE, 'tool-run-history-'))

  return {
    E2E_MODEL_DOWNLOAD: 'success',
    UNPLATFORM_MODELS_DIR: modelsDir,
    E2E_TOOL_RUN_HOLD_MS: '3000',
  }
}

async function clickVisible(driver, selector) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible ${selector}`)
  }
}

async function enterImageTool(driver, tool) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="${tool}"]')`,
    WAIT_MS,
    `the ${tool} tool bar`,
  )
}

async function enterVideoTool(driver, tool) {
  await clickVisible(driver, '[data-generator-panel] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    `the ${tool} video tool bar`,
  )
}

async function pickImageGeneration(driver, title) {
  await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await waitForLabel(driver, `Use ${title} generation`, WAIT_MS)
  await driver.clickLabel(`Use ${title} generation`)
}

async function pickVideoGeneration(driver, title) {
  await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
  await waitPicker(driver)
  await pickerTab(driver, 'Video generations')
  await waitForLabel(driver, `Use ${title} generation`, WAIT_MS)
  await driver.clickLabel(`Use ${title} generation`)
}

async function waitPrimaryReady(driver, selector) {
  await driver.waitFor(
    `document.querySelector(${JSON.stringify(selector)})?.disabled === false`,
    WAIT_MS,
    'the tool primary button',
  )
}

async function imageVersionRunCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e history tool run image ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await enterImageTool(driver, 'upscale')
    await pickImageGeneration(driver, record.preset.title)
    await waitPrimaryReady(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')

    const card = `[data-demo-record="${record.id}"]`

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${card} [data-run-badge]`)})`,
      AT_ONCE_MS,
      'the run badge on the card while the tool run starts',
    )

    console.log(`# screenshot ${await driver.captureScreenshot('history-tool-run-image-running')}`)

    await driver.waitFor(
      `(() => {
        const badge = document.querySelector(${JSON.stringify(`${card} [data-edit-badge]`)})
        return badge !== null && badge.innerText.trim() === '2'
      })()`,
      WAIT_MS,
      'the card version badge after the run',
    )
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`${card} [data-run-badge]`)})`,
      WAIT_MS,
      'the run badge to clear after the run',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${card} img[src*="/api/thumbs/edits/${record.id}/"]`)})`,
      WAIT_MS,
      'the card thumb of the result version',
    )
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  } catch (error) {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
    throw error
  }
}

async function videoVersionRunCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e history tool run video ${String(Date.now())}`, {
    resolution: '480p',
  })

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Video')
    await setView(driver, 'List')
    await enterVideoTool(driver, 'upscale')
    await pickVideoGeneration(driver, record.preset.title)
    await waitPrimaryReady(driver, '[data-video-tool-mode] [data-tool-bar-primary]')
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')

    const row = `[data-demo-record="${record.id}"]`

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${row} [data-run-badge]`)})`,
      AT_ONCE_MS,
      'the run badge on the row while the tool run starts',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${row} [data-edit-run]`)})`,
      AT_ONCE_MS,
      'the running row in the version strip',
    )

    console.log(
      `# screenshot ${await driver.captureScreenshot('history-tool-run-video-list-running')}`,
    )

    await driver.waitFor(
      `document.querySelectorAll(${JSON.stringify(`${row} [data-edit-version]`)}).length >= 2`,
      WAIT_MS,
      'the completed row in the version strip after the run',
    )
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`${row} [data-edit-run]`)})`,
      WAIT_MS,
      'the running row to leave the version strip',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${row} [data-edit-version][data-edit-current="true"]`)})`,
      WAIT_MS,
      'the completed result version in the strip',
    )
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  } catch (error) {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
    throw error
  }
}

async function paintMask(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The clean up canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.35
  const endX = startX + rect.width * 0.3

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 20; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 20,
      y: startY,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function waitCompletedImage(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/images/${id}`).catch(() => null)

    if (record !== null && record.status === 'completed') {
      return record
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The new image ${id} did not complete`)
}

async function historyItemNewItemCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e history clean up ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  await seedCoverVersion(server, record, output)

  let createdId = null

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await enterImageTool(driver, 'clean_up')
    await pickImageGeneration(driver, record.preset.title)
    await waitPrimaryReady(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')

    await driver.waitFor(
      `window.__e2e.exists('[data-download-run]') || window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      15_000,
      'the Clean up model dialog or mask editor',
    )

    if (await driver.evaluate(`window.__e2e.exists('[data-download-run]')`)) {
      await clickVisible(driver, '[data-download-run]')
      await driver.waitFor(
        `!window.__e2e.exists('[data-download-run]')`,
        WAIT_MS,
        'the Clean up model dialog to close',
      )
    }

    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(EDITOR)})`, WAIT_MS, 'the editor')
    await driver.waitFor(
      `document.querySelector('[data-mask-bar]')?.dataset.maskReady === 'true'`,
      WAIT_MS,
      'the mask editor to finish loading',
    )
    const openedEngine = await driver.evaluate(`(() => {
      const chip = document.querySelector('[data-clean-up-engine-chip]')
      if (chip === null || chip.disabled) return false
      chip.click()
      return true
    })()`)

    if (!openedEngine) {
      throw new Error('The clean up engine picker is not usable')
    }

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Clean up engine"] [data-model-option]')`,
      WAIT_MS,
      'the clean up engine list',
    )

    const picked = await driver.evaluate(`(() => {
      const rows = [...document.querySelectorAll('[aria-label="Clean up engine"] [data-model-option]')]
      const row = rows.find((node) => {
        return (node.innerText ?? '').includes('Demo Clean Up') && node.getAttribute('aria-disabled') !== 'true'
      })
      if (row === undefined) return false
      row.click()
      return true
    })()`)

    if (!picked) {
      throw new Error('No custom Demo Clean Up engine')
    }

    await paintMask(driver)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(SUBMIT)})?.disabled === false`,
      WAIT_MS,
      'the clean up submit',
    )
    await driver.evaluate(`(() => {
      window.__historyPlaceholderSeen = null
      const record = () => {
        const node = document.querySelector('[data-tool-placeholder]')
        if (node === null) return
        const id = node.getAttribute('data-tool-placeholder')
        if (id === null || window.__historyPlaceholderSeen !== null) return
        const card = document.querySelector('[data-demo-record="' + id + '"]')
        window.__historyPlaceholderSeen = { id, hasCard: card !== null }
      }
      const observer = new MutationObserver(record)
      observer.observe(document.body, { childList: true, subtree: true, attributes: true })
      window.__historyPlaceholderObserver = observer
    })()`)
    await driver.mouseClick(SUBMIT)

    const seen = await driver.waitFor(
      `window.__historyPlaceholderSeen`,
      AT_ONCE_MS,
      'the placeholder card for a new-item run on a history item',
    )

    assert(seen.hasCard, `No History card for the running clean up ${String(seen.id)}`)
    createdId = seen.id
    console.log(
      `# screenshot ${await driver.captureScreenshot('history-tool-run-new-item-placeholder')}`,
    )

    const created = await waitCompletedImage(server, createdId)

    assert(
      created.id === createdId,
      `The new item id ${created.id} differs from the run ${String(createdId)}`,
    )
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`[data-tool-placeholder="${String(createdId)}"]`)})`,
      WAIT_MS,
      'the placeholder to give way to the result card',
    )
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[data-demo-record="${String(createdId)}"]`)})`,
      WAIT_MS,
      'the result card in History',
    )
  } finally {
    if (createdId !== null) {
      await server.api(`/api/images/${createdId}`, { method: 'DELETE' }).catch(() => null)
    }

    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const toolRunHistoryCases = [
  {
    name: 'tool/history-version-image',
    run: imageVersionRunCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '3000', UPSCALE_MOCK: '1' },
  },
  {
    name: 'tool/history-version-video-list',
    run: videoVersionRunCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '3000', VIDEO_TOOL_MOCK: '1', UPSCALE_MOCK: '1' },
  },
  {
    name: 'tool/history-new-item-placeholder',
    run: historyItemNewItemCase,
    serverEnv: missingModelEnv,
  },
]
