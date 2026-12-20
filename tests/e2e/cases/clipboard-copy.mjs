import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { grantClipboardPermissions } from '../lib/cdp.mjs'
import {
  captureDpr2,
  gotoTab,
  openApp,
  resetLocal,
  setView,
  tileClick,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const DETAILS_ROWS = '[role="dialog"] [data-edit-version]'
const MENU_ITEM = '[role="menuitem"]'

function version(params) {
  const { id, parentId, label, file, width, height } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

async function solidPng(file, size, color) {
  await sharp({
    create: { width: size.width, height: size.height, channels: 3, background: color },
  })
    .png()
    .toFile(file)
}

async function seedVersions(server) {
  const record = await seedImage(server, `e2e clipboard ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const rootId = randomUUID()
  const secondId = randomUUID()
  const thirdId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const secondFile = `${secondId}.png`
  const thirdFile = `${thirdId}.png`

  await fs.mkdir(dir, { recursive: true })
  await solidPng(path.join(dir, secondFile), output, { r: 255, g: 0, b: 0 })
  await solidPng(path.join(dir, thirdFile), output, { r: 0, g: 255, b: 0 })
  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({
      recordId: record.id,
      coverId: rootId,
      versions: [
        version({
          id: rootId,
          parentId: null,
          label: 'Original',
          file: `images/${output.file}`,
          width: output.width,
          height: output.height,
        }),
        version({
          id: secondId,
          parentId: rootId,
          label: 'Upscale 2x',
          file: `edits/${record.id}/${secondFile}`,
          width: output.width,
          height: output.height,
        }),
        version({
          id: thirdId,
          parentId: secondId,
          label: 'Remove background',
          file: `edits/${record.id}/${thirdFile}`,
          width: output.width,
          height: output.height,
        }),
      ],
    }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: rootId }),
  })

  return { record, output, rootId, secondId, thirdId, versionCount: 3 }
}

async function menuLabels(driver) {
  return driver.evaluate(`window.__e2e.all(${JSON.stringify(MENU_ITEM)}).map((node) => {
    return node.innerText.trim()
  })`)
}

function menuLabel(label) {
  return label.replace(/\s*(Cmd\+C|Ctrl\+C)\s*$/, '').trim()
}

async function clickMenuLabel(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const item = window.__e2e.all(${JSON.stringify(MENU_ITEM)}).find((node) => {
      const text = node.innerText.replace(/\\s*(Cmd\\+C|Ctrl\\+C)\\s*$/, '').trim()
      return text === ${JSON.stringify(label)}
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The menu has no ${label} item`)
  }
}

async function waitForToast(driver, text) {
  await driver.waitFor(
    `window.__e2e.all('[data-sonner-toast]').some((node) => node.innerText.includes(${JSON.stringify(text)}))`,
    15_000,
    `the ${text} toast`,
  )
}

async function readClipboardTypes(driver) {
  await driver.send('Page.bringToFront')

  return driver.evaluate(`(async () => {
    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error('clipboard read timed out')), 5000)
    })
    const items = await Promise.race([navigator.clipboard.read(), timeout])
    return items.flatMap((item) => item.types)
  })()`)
}

async function runImageMenu(context, selector) {
  const { driver, width, height } = context

  await driver.mouseClick(selector)
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the image more menu')

  const labels = await menuLabels(driver)
  const downloadIndex = labels.findIndex((label) => {
    return menuLabel(label) === 'Download'
  })
  const copyIndex = labels.findIndex((label) => {
    return menuLabel(label) === 'Copy'
  })

  if (downloadIndex < 0 || copyIndex !== downloadIndex + 1) {
    throw new Error(`Copy is not right after Download: ${JSON.stringify(labels)}`)
  }

  if (!/Cmd\+C|Ctrl\+C/.test(labels[copyIndex] ?? '')) {
    throw new Error(`Copy has no shortcut hint: ${JSON.stringify(labels[copyIndex])}`)
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `clipboard-image-menu-${String(width)}`,
  })

  await clickMenuLabel(driver, 'Copy')
  await waitForToast(driver, 'Copied')

  const types = await readClipboardTypes(driver)

  if (!types.includes('image/png')) {
    throw new Error(`The clipboard has no image/png for the image: ${JSON.stringify(types)}`)
  }

  await waitForToastsToClear(driver)

  console.log(`# clipboard image ${String(width)} wrote ${types.join(', ')}`)
}

async function runVersionCopy(context, seeded) {
  const { driver, width, height } = context
  const row = `[role="dialog"] [data-edit-version="${seeded.secondId}"]`
  const copySelector = `${row} button[aria-label="Copy to clipboard"]`
  const thumbSelector = `${row} [data-version-thumb]`

  await tileClick(driver, 'Open image details')
  await driver.waitFor(
    `window.__e2e.all(${JSON.stringify(DETAILS_ROWS)}).length === ${String(seeded.versionCount)}`,
    WAIT_MS,
    'the version rows',
  )

  await driver.hover(thumbSelector)
  await driver.waitFor(
    `(() => {
      const node = document.querySelector(${JSON.stringify(copySelector)})
      return node !== null && Number(getComputedStyle(node).opacity) > 0.9
    })()`,
    10_000,
    'the version copy icon on hover',
  )

  await captureDpr2({
    driver,
    width,
    height,
    name: `clipboard-version-hover-${String(width)}`,
  })

  await driver.hover(thumbSelector)
  await driver.waitFor(
    `Number(getComputedStyle(document.querySelector(${JSON.stringify(copySelector)})).opacity) > 0.9`,
    10_000,
    'the copy icon after the proof viewport change',
  )

  await driver.hover(copySelector)
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.trim() === 'Copy to clipboard')`,
    10_000,
    'the version copy tooltip',
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    10_000,
    'the version copy tooltip to close',
  )

  const before = await driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const cover = document.querySelector('[aria-label^="Set "][aria-label$=" as cover"][aria-pressed="true"]')
    return {
      hasDialog: dialog !== null,
      coverPressed: cover !== null,
      currentRows: window.__e2e.all(${JSON.stringify(DETAILS_ROWS)})
        .filter((node) => node.getAttribute('data-edit-current') === 'true')
        .map((node) => node.getAttribute('data-edit-version')),
    }
  })()`)

  await driver.mouseClick(copySelector)
  await waitForToast(driver, 'Copied')

  const types = await readClipboardTypes(driver)

  if (!types.includes('image/png')) {
    throw new Error(`The clipboard has no image/png for the version: ${JSON.stringify(types)}`)
  }

  const after = await driver.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]')
    const cover = document.querySelector('[aria-label^="Set "][aria-label$=" as cover"][aria-pressed="true"]')
    return {
      hasDialog: dialog !== null,
      coverPressed: cover !== null,
      currentRows: window.__e2e.all(${JSON.stringify(DETAILS_ROWS)})
        .filter((node) => node.getAttribute('data-edit-current') === 'true')
        .map((node) => node.getAttribute('data-edit-version')),
    }
  })()`)

  if (JSON.stringify(before) !== JSON.stringify(after) || !after.hasDialog || !after.coverPressed) {
    throw new Error(`Copying the version changed the viewer: ${JSON.stringify({ before, after })}`)
  }

  await waitForToastsToClear(driver)

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  await driver.focus(`${row} [data-version-open]`)
  await driver.pressKey('Tab')
  await driver.waitFor(
    `document.activeElement === document.querySelector(${JSON.stringify(copySelector)})`,
    10_000,
    'the copy button focus',
  )
  await driver.waitFor(
    `document.querySelector(${JSON.stringify(copySelector)})?.matches(':focus-visible') === true`,
    10_000,
    'the copy button focus-visible state',
  )
  await driver.waitFor(
    `Number(getComputedStyle(document.querySelector(${JSON.stringify(copySelector)})).opacity) > 0.9`,
    10_000,
    'the copy icon on keyboard focus',
  )

  const outline = await driver.evaluate(
    `getComputedStyle(document.querySelector(${JSON.stringify(copySelector)})).outlineStyle`,
  )

  if (outline !== 'none') {
    throw new Error(`The version copy button shows a focus ring: ${String(outline)}`)
  }

  const enter = {
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  }

  await driver.send('Input.dispatchKeyEvent', { ...enter, type: 'keyDown', text: '\r' })
  await driver.send('Input.dispatchKeyEvent', { ...enter, type: 'keyUp' })
  await waitForToast(driver, 'Copied')
  await waitForToastsToClear(driver)
  await driver.pressKey('Escape')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, 10_000, 'the viewer to close')

  console.log(`# clipboard version ${String(width)} wrote ${types.join(', ')}`)
}

async function runVideoMenu(context) {
  const { driver, width, height } = context
  const video = await context.fixture('savedVideo')
  const selector = `#history-item-${video.id} [aria-label="More actions"]`

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${video.id}')`,
    WAIT_MS,
    'the video tile',
  )
  await driver.mouseClick(selector)
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the video more menu')

  const labels = await menuLabels(driver)
  const copyItem = labels.find((label) => {
    return menuLabel(label) === 'Copy'
  })

  if (copyItem !== undefined) {
    throw new Error(`The browser video menu offers Copy: ${JSON.stringify(labels)}`)
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `clipboard-video-menu-${String(width)}`,
  })

  await driver.pressKey('Escape')
}

async function clipboardCase(context) {
  const { driver, server } = context
  const origin = new URL(server.baseUrl).origin
  const seeded = await seedVersions(server)
  const video = await context.fixture('savedVideo')

  await grantClipboardPermissions(driver, origin)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageView, STORAGE_KEYS.historyView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${seeded.output.id}')`,
      WAIT_MS,
      'the seeded image tile',
    )

    await runImageMenu(context, `#history-item-${seeded.output.id} [aria-label="More actions"]`)
    await runVersionCopy(context, seeded)
    await runVideoMenu(context)

    console.log(`# clipboard case passed with video ${video.id}`)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
    await resetLocal(driver, [STORAGE_KEYS.imageView, STORAGE_KEYS.historyView]).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/**', 'src/lib/clipboard.ts', 'src/lib/platform/**']

export const clipboardCopyCases = [
  {
    name: 'clipboard/copy-media',
    run: clipboardCase,
  },
]
