import { clickLabelPrefix, openApp } from '../lib/dom.mjs'

const WAIT_MS = 15_000

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
}

async function openStorage(driver) {
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.all('[data-model-row]').length === 3`,
    WAIT_MS,
    'three built-in model rows',
  )
}

async function readRows(driver) {
  return driver.evaluate(`(() => {
    return window.__e2e.all('[data-model-row]').map((row) => {
      return {
        title: row.querySelector('[data-model-size]')?.parentElement?.parentElement?.innerText ?? '',
        size: row.querySelector('[data-model-size]')?.innerText ?? '',
        state: row.getAttribute('data-model-state'),
      }
    })
  })()`)
}

async function openDownloadDialog(driver) {
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-row]')
    if (row === null) return false
    const button = Array.from(row.querySelectorAll('button')).find((node) => {
      return node.innerText.trim() === 'Download'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Download button in the first model row')
  }

  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('Download upscaler'))`,
    WAIT_MS,
    'the download dialog',
  )
}

async function assertDialog(driver) {
  const result = await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => {
      return node.innerText.includes('Download upscaler')
    })
    if (dialog === undefined) return null
    const labels = Array.from(dialog.querySelectorAll('button')).map((node) => node.innerText.trim())
    return {
      hasCancel: labels.includes('Cancel'),
      hasDownload: labels.includes('Download'),
      text: dialog.innerText,
    }
  })()`)

  if (result === null) {
    throw new Error('Download dialog disappeared')
  }

  if (!result.hasCancel || !result.hasDownload) {
    throw new Error(`Dialog buttons missing: ${JSON.stringify(result)}`)
  }

  if (!result.text.includes('4.6 MB') || !result.text.includes('BSD-3-Clause')) {
    throw new Error(`Dialog details missing: ${result.text}`)
  }
}

async function closeDialog(driver) {
  await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => {
      return node.innerText.includes('Download upscaler')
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
  const { driver } = context

  await openApp(context)
  await openStorage(driver)

  const rows = await readRows(driver)

  if (rows.length !== 3) {
    throw new Error(`Expected three model rows, got ${rows.length}`)
  }

  for (const row of rows) {
    if (row.size.trim() === '') {
      throw new Error(`Model row has no size: ${JSON.stringify(row)}`)
    }
  }

  await openDownloadDialog(driver)
  await assertDialog(driver)
  await shoot(driver, 'models-download-dialog')
  await closeDialog(driver)
  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').every((node) => !node.innerText.includes('Download upscaler'))`,
    WAIT_MS,
    'the download dialog to close',
  )
}

export const modelsCases = [
  {
    name: 'models/storage-dialog',
    run: modelsStorage,
  },
]
