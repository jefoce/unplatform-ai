import { clickLabelPrefix, openApp } from '../lib/dom.mjs'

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

export const widths = [1440, 2560]

export const globs = ['src/features/settings/**', 'src/features/models/**']

export const modelsCases = [
  {
    name: 'models/storage-dialog',
    run: modelsStorage,
  },
]
