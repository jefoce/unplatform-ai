import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, openImagePicker, pickerTab, resetLocal } from '../lib/dom.mjs'

/**
 * Folder files keep the upload tile preview control and reference count.
 */
async function folderTileCase(context) {
  const { driver, server, width } = context
  const folderDir = path.join(server.storageRoot, 'e2e-folder-tile')

  await fs.mkdir(folderDir, { recursive: true })
  await fs.copyFile(
    new URL('../../fixtures/media/sample.png', import.meta.url),
    path.join(folderDir, 'sample.png'),
  )

  const folder = await server.api('/api/folders', {
    method: 'POST',
    body: JSON.stringify({ path: folderDir }),
  })

  try {
    await openApp(context)
    await resetLocal(driver, ['unplatform-ai:image-draft', 'unplatform-ai:image-view'])
    await gotoTab(driver, 'Image')
    await openImagePicker(driver)
    await driver.waitFor(
      `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folder.name)})`,
      15_000,
      'the folder tab',
    )
    await pickerTab(driver, folder.name)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Preview sample.png"]')`,
      15_000,
      'the folder preview control',
    )
    await driver.clickLabel('Select sample.png')
    await driver.waitFor(
      `(() => {
        const select = document.querySelector('[aria-label="Select sample.png"]')
        return select?.parentElement?.innerText.includes('1') === true
      })()`,
      15_000,
      'the folder reference count',
    )

    await driver.hover('[aria-label="Select sample.png"]')
    console.log(`# screenshot ${await driver.captureScreenshot(`folder-tile-${String(width)}`)}`)

    await driver.clickLabel('Preview sample.png')
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [aria-label="Close"]')`,
      15_000,
      'the folder preview',
    )
  } finally {
    await fs.rm(folderDir, { recursive: true, force: true })
    await server.api(`/api/folders/${folder.id}`, { method: 'DELETE' }).catch(() => {})
  }
}

export const folderTileCases = [
  {
    name: 'folder-tile/preview-count',
    run: folderTileCase,
  },
]
