import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, pickerTab, resetLocal } from '../lib/dom.mjs'
import { connectFolder } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

function iconExpression(name) {
  const selector = `[aria-label="Preview ${name}"] svg`

  return `(() => {
    const icon = document.querySelector(${JSON.stringify(selector)})
    if (icon === null) return null
    const rect = icon.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`
}

function sameBox(before, after) {
  const keys = ['x', 'y', 'width', 'height']

  return keys.every((key) => {
    return Math.abs(before[key] - after[key]) < 0.01
  })
}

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
  await fs.copyFile(
    new URL('../../fixtures/media/sample.mp3', import.meta.url),
    path.join(folderDir, 'sample.mp3'),
  )

  const folder = await connectFolder(server, folderDir)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.videoDraft])
    await gotoTab(driver, 'Video')
    await driver.waitFor(
      `window.__e2e.all('button').some((node) => {
        return node.innerText.trim() === 'References' && node.getClientRects().length > 0
      })`,
      15_000,
      'the references tab',
    )
    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box]')`,
      10_000,
      'the video references box',
    )
    const opened = await driver.evaluate(`(() => {
      const button = window.__e2e.all('button').find((node) => {
        return node.getAttribute('aria-label') === 'Add references' || node.innerText.trim().startsWith('Add references')
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('No add references control')
    }

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Close picker"]')`,
      15_000,
      'the references picker',
    )
    await driver.waitFor(
      `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(folder.name)})`,
      15_000,
      'the folder tab',
    )
    await pickerTab(driver, folder.name)
    const tabFit = await driver.evaluate(`(() => {
      const tab = window.__e2e.all('button[aria-pressed="true"]').find((node) => {
        return node.innerText.trim() === ${JSON.stringify(folder.name)}
      })
      if (tab === undefined) return null
      const strip = tab.closest('div.overflow-x-auto')
      const add = window.__e2e.all('button').find((node) => {
        return node.innerText.trim() === 'Add folder'
      })
      if (strip === null || add === undefined) return null
      const header = strip.parentElement
      if (header === null) return null
      const tabRect = tab.getBoundingClientRect()
      const stripRect = strip.getBoundingClientRect()
      const addRect = add.getBoundingClientRect()
      const headerRect = header.getBoundingClientRect()
      return {
        tabLeft: tabRect.left,
        tabRight: tabRect.right,
        stripLeft: stripRect.left,
        stripRight: stripRect.right,
        addLeft: addRect.left,
        addRight: addRect.right,
        addTop: addRect.top,
        addBottom: addRect.bottom,
        addWidth: addRect.width,
        addHeight: addRect.height,
        headerLeft: headerRect.left,
        headerRight: headerRect.right,
        headerTop: headerRect.top,
        headerBottom: headerRect.bottom,
        viewportWidth: window.innerWidth,
      }
    })()`)

    if (tabFit === null) {
      throw new Error('No active folder tab, tab strip or Add folder control')
    }

    if (tabFit.tabLeft < tabFit.stripLeft - 1 || tabFit.tabRight > tabFit.stripRight + 1) {
      throw new Error(
        `The active folder tab ${String(Math.round(tabFit.tabLeft))}-${String(
          Math.round(tabFit.tabRight),
        )} sits outside the tab strip ${String(Math.round(tabFit.stripLeft))}-${String(
          Math.round(tabFit.stripRight),
        )}`,
      )
    }

    if (
      tabFit.addWidth <= 0 ||
      tabFit.addHeight <= 0 ||
      tabFit.addLeft < tabFit.headerLeft - 1 ||
      tabFit.addRight > tabFit.headerRight + 1 ||
      tabFit.addRight > tabFit.viewportWidth + 1 ||
      tabFit.addTop < tabFit.headerTop - 1 ||
      tabFit.addBottom > tabFit.headerBottom + 1
    ) {
      throw new Error(`The Add folder button ${JSON.stringify(tabFit)} is clipped`)
    }

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Preview sample.png"]')`,
      15_000,
      'the folder preview control',
    )
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Preview sample.mp3"]')`,
      15_000,
      'the folder audio preview control',
    )

    await driver.hover('[aria-label="Select sample.png"]')
    const before = await driver.evaluate(iconExpression('sample.png'))

    if (before === null) {
      throw new Error('No folder preview icon')
    }

    await driver.hover('[aria-label="Preview sample.png"]')
    await new Promise((resolve) => {
      setTimeout(resolve, 150)
    })

    const after = await driver.evaluate(iconExpression('sample.png'))

    if (after === null || !sameBox(before, after)) {
      throw new Error(`Folder icon moved ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
    }

    console.log(
      `# folder icon ${String(width)} before ${JSON.stringify(before)} after ${JSON.stringify(after)}`,
    )

    await driver.clickLabel('Select sample.png')
    await driver.waitFor(
      `document.querySelector('[aria-label="Select sample.png"]').getAttribute('aria-pressed') === 'true'`,
      15_000,
      'the folder selection',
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

export const widths = [1440, 2560]

export const globs = ['src/features/media-picker/**']

export const folderTileCases = [
  {
    name: 'folder-tile/preview-count',
    run: folderTileCase,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '1' },
  },
]
