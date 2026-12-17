import fs from 'node:fs/promises'
import path from 'node:path'

import { clickLabelPrefix, gotoTab, openApp, setView } from '../lib/dom.mjs'

const WAIT_MS = 15_000

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
}

async function openStorage(driver, count) {
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.all('[data-storage-section] [data-model-row]').length === ${String(count)}`,
    WAIT_MS,
    `${String(count)} built-in model rows`,
  )
}

async function readRows(driver) {
  return driver.evaluate(`(() => {
    return window.__e2e.all('[data-storage-section] [data-model-row]').map((row) => {
      return {
        title: row.querySelector('[data-model-size]')?.parentElement?.parentElement?.innerText ?? '',
        size: row.querySelector('[data-model-size]')?.innerText ?? '',
        state: row.getAttribute('data-model-state'),
      }
    })
  })()`)
}

async function openDownloadDialog(driver, title) {
  const clicked = await driver.evaluate(`(() => {
    const row = window.__e2e.all('[data-storage-section] [data-model-row]').find((node) => {
      return node.innerText.includes(${JSON.stringify(title)})
    })
    if (row === undefined) return false
    const button = Array.from(row.querySelectorAll('button')).find((node) => {
      return node.innerText.trim() === 'Download'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No Download button for ${title}`)
  }

  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(title)}))`,
    WAIT_MS,
    'the download dialog',
  )
}

async function assertDialog(driver, expected) {
  const { id, title, license, size } = expected
  const result = await driver.evaluate(`(() => {
    const dialog = window.__e2e
      .all('[role="dialog"]')
      .filter((node) => {
        return node.innerText.includes(${JSON.stringify(title)})
      })
      .at(-1)
    if (dialog === undefined) return null
    const labels = Array.from(dialog.querySelectorAll('button')).map((node) => node.innerText.trim())
    const footerHeights = Array.from(dialog.querySelectorAll('button'))
      .filter((node) => {
        const text = node.innerText.trim()
        return text === 'Cancel' || text === 'Download'
      })
      .map((node) => Math.round(node.getBoundingClientRect().height))
    return {
      hasCancel: labels.includes('Cancel'),
      hasDownload: labels.includes('Download'),
      footerHeights,
      text: dialog.innerText,
    }
  })()`)

  if (result === null) {
    throw new Error('Download dialog disappeared')
  }

  if (!result.hasCancel || !result.hasDownload) {
    throw new Error(`Dialog buttons missing: ${JSON.stringify(result)}`)
  }

  if (result.footerHeights.length !== 2 || result.footerHeights.some((height) => height !== 36)) {
    throw new Error(`The storage dialog footer heights are ${JSON.stringify(result.footerHeights)}`)
  }

  if (!result.text.includes(size) || !result.text.includes(license)) {
    throw new Error(`Dialog details missing: ${result.text}`)
  }

  if (result.text.includes(id)) {
    throw new Error(`The storage dialog shows the pack id: ${result.text}`)
  }
}

async function closeDialog(driver, title) {
  await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => {
      return node.innerText.includes(${JSON.stringify(title)})
    })
    if (dialog === undefined) return false
    const button = Array.from(dialog.querySelectorAll('button')).find((node) => {
      return node.innerText.trim() === 'Cancel'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)
}

async function modelsStorage(context) {
  const { driver, server } = context
  const builtin = await server.api('/api/models/builtin')

  await openApp(context)
  await openStorage(driver, builtin.length)

  const rows = await readRows(driver)

  if (rows.length !== builtin.length) {
    throw new Error(`Expected ${String(builtin.length)} model rows, got ${rows.length}`)
  }

  for (const row of rows) {
    if (row.size.trim() === '') {
      throw new Error(`Model row has no size: ${JSON.stringify(row)}`)
    }
  }

  const model = builtin[0]
  const firstRow = rows[0]
  const title = model.title

  if (firstRow.title.includes(model.id)) {
    throw new Error(`The storage row shows the pack id: ${firstRow.title}`)
  }

  await openDownloadDialog(driver, title)
  await assertDialog(driver, {
    id: model.id,
    title,
    license: model.license.id,
    size: firstRow.size,
  })
  await shoot(driver, 'models-download-dialog')
  await closeDialog(driver, title)
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').every((node) => !node.innerText.includes(${JSON.stringify(title)}))`,
    WAIT_MS,
    'the download dialog to close',
  )
}

const UPDATE_MODEL = {
  id: 'realesr-x4v3',
  title: 'Real-ESRGAN x4 v3',
}
const TOOL_UPDATE_MODEL = {
  id: 'realesr-anime6b',
  title: 'Real-ESRGAN Anime 6B',
  // Tool engine rows show the tier label, not the built-in model title.
  label: 'Anime',
}

async function seedOutdatedModel(server, model) {
  const dir = path.join(server.storageRoot, 'models', model.id)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'model.onnx'), 'old')
  await fs.writeFile(
    path.join(dir, '.installed.json'),
    `${JSON.stringify({
      archiveSha256: '0'.repeat(64),
      bytes: 1,
      license: 'MIT',
      installedAt: new Date().toISOString(),
    })}\n`,
    { mode: 0o600 },
  )
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, 'the DPR 2 override')
  console.log(`# screenshot ${await driver.captureScreenshot(name)}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function waitForState(server, modelId, state) {
  const builtin = await server.api('/api/models/builtin')
  const model = builtin.find((entry) => {
    return entry.id === modelId
  })

  if (model?.state !== state) {
    throw new Error(`${modelId} ended ${String(model?.state)}, wanted ${state}`)
  }
}

async function modelsUpdateOutdated(context) {
  const { driver, server } = context

  await seedOutdatedModel(server, TOOL_UPDATE_MODEL)
  await seedOutdatedModel(server, UPDATE_MODEL)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')

  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
    WAIT_MS,
    'the Upscale tool row',
  )
  await driver.click('[data-tool-picker-row="upscale"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    WAIT_MS,
    'the image upscale tool bar',
  )
  await driver.click('[data-image-prompt-bar] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[role="radiogroup"][aria-label="Tool model"] [data-model-option]')`,
    WAIT_MS,
    'the tool engine menu',
  )

  const toolRow = await driver.evaluate(`(() => {
    const row = window.__e2e
      .all('[role="radiogroup"][aria-label="Tool model"] [data-model-option]')
      .find((node) => {
        const title = node.querySelector('[data-option-text] > span')
        return title !== null && title.innerText.trim() === ${JSON.stringify(TOOL_UPDATE_MODEL.label)}
      })
    if (row === undefined) return null
    const button = row.parentElement?.querySelector('[data-model-download]')
    return {
      text: row.innerText,
      label: button?.innerText.trim() ?? null,
    }
  })()`)

  if (
    toolRow === null ||
    !toolRow.text.includes('Update available') ||
    toolRow.label !== 'Update'
  ) {
    throw new Error(`The tool engine menu outdated row is ${JSON.stringify(toolRow)}`)
  }

  const toolClicked = await driver.evaluate(`(() => {
    const row = window.__e2e
      .all('[role="radiogroup"][aria-label="Tool model"] [data-model-option]')
      .find((node) => {
        const title = node.querySelector('[data-option-text] > span')
        return title !== null && title.innerText.trim() === ${JSON.stringify(TOOL_UPDATE_MODEL.label)}
      })
    const button = row?.parentElement?.querySelector('[data-model-download]')
    if (button === null || button === undefined) return false
    button.click()
    return true
  })()`)

  if (!toolClicked) {
    throw new Error('The tool engine menu Update button was not clickable')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-download-run]')`,
    WAIT_MS,
    'the tool update dialog',
  )
  await driver.click('[data-download-run]')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [role="progressbar"]')`,
    WAIT_MS,
    'the tool update progress',
  )
  await driver.waitFor(
    `!window.__e2e.exists('[data-download-run]') && !window.__e2e.exists('[data-download-row]')`,
    WAIT_MS,
    'the tool update dialog to close',
  )
  await waitForState(server, TOOL_UPDATE_MODEL.id, 'installed')

  await clickLabelPrefix(driver, 'Settings')
  await openStorage(driver, (await server.api('/api/models/builtin')).length)
  await driver.waitFor(
    `window.__e2e.all('[data-storage-section] [data-model-row]').some((row) => {
      return row.innerText.includes(${JSON.stringify(UPDATE_MODEL.title)}) && row.getAttribute('data-model-state') === 'outdated'
    })`,
    WAIT_MS,
    'the outdated model row',
  )

  const rowClicked = await driver.evaluate(`(() => {
    const row = window.__e2e
      .all('[data-storage-section] [data-model-row]')
      .find((node) => node.innerText.includes(${JSON.stringify(UPDATE_MODEL.title)}))
    const button = Array.from(row?.querySelectorAll('button') ?? []).find((node) => {
      return node.innerText.trim() === 'Update'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!rowClicked) {
    throw new Error(`No Update button for ${UPDATE_MODEL.title}`)
  }

  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => {
      return node.innerText.includes(${JSON.stringify(`Update ${UPDATE_MODEL.title}`)})
    })`,
    WAIT_MS,
    'the update dialog',
  )

  const dialogClicked = await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => {
      return node.innerText.includes(${JSON.stringify(`Update ${UPDATE_MODEL.title}`)})
    })
    const button = Array.from(dialog?.querySelectorAll('button') ?? []).find((node) => {
      return node.innerText.trim() === 'Update'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!dialogClicked) {
    throw new Error('The update dialog has no Update button')
  }

  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [role="progressbar"]')`,
    WAIT_MS,
    'the storage update progress',
  )
  await shoot(driver, `models-update-progress-${String(context.width)}`)
  await captureDpr2(context, driver, `r50-models-update-progress-${String(context.width)}`)

  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"] [role="progressbar"]') && window.__e2e.all('[data-storage-section] [data-model-row]').some((row) => {
      return row.innerText.includes(${JSON.stringify(UPDATE_MODEL.title)}) && row.getAttribute('data-model-state') === 'installed'
    })`,
    WAIT_MS,
    'the model row to finish installed',
  )
  await waitForState(server, UPDATE_MODEL.id, 'installed')
  await shoot(driver, `models-update-installed-${String(context.width)}`)
  await captureDpr2(context, driver, `r50-models-update-installed-${String(context.width)}`)
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/settings/**',
  'src/features/models/**',
  'src/features/tools/**',
  'src/server/models/**',
  'src/server/services/tool-availability.ts',
]

export const modelsCases = [
  {
    name: 'models/storage-dialog',
    run: modelsStorage,
  },
  {
    name: 'models/update-outdated',
    run: modelsUpdateOutdated,
    serverEnv: { E2E_MODEL_DOWNLOAD: 'success' },
  },
]
