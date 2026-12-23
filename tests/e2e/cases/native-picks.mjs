import fs from 'node:fs/promises'
import path from 'node:path'

import { TEMP_BASE } from '../lib/cdp.mjs'
import { captureDpr2, openImagePicker } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const SHELL =
  "window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')"
const FIXTURE = new URL('../../fixtures/media/sample.png', import.meta.url)
const FOLDER_PICKER_HOME = path.join(TEMP_BASE, 'native-picker-home')

await fs.mkdir(FOLDER_PICKER_HOME, { recursive: true })

function activeDialogExpression() {
  return `[...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].find((node) => node.getClientRects().length > 0)`
}

async function waitForDialog(driver, label) {
  await driver.waitFor(`${activeDialogExpression()} !== undefined`, WAIT_MS, label)
}

async function waitForDialogGone(driver) {
  await driver.waitFor(
    `${activeDialogExpression()} === undefined`,
    WAIT_MS,
    'the add folder dialog to close',
  )
}

async function waitForDialogButton(driver, text) {
  await driver.waitFor(
    `(() => {
      const dialog = ${activeDialogExpression()}
      if (dialog === undefined) return false
      return [...dialog.querySelectorAll('button')].some((node) => {
        return node.innerText.trim() === ${JSON.stringify(text)} && !node.disabled
      })
    })()`,
    WAIT_MS,
    `the ${text} button`,
  )
}

async function waitForDialogButtonStart(driver, prefix) {
  await driver.waitFor(
    `(() => {
      const dialog = ${activeDialogExpression()}
      if (dialog === undefined) return false
      return [...dialog.querySelectorAll('button')].some((node) => {
        return node.innerText.trim().startsWith(${JSON.stringify(prefix)}) && !node.disabled
      })
    })()`,
    WAIT_MS,
    `the ${prefix} button`,
  )
}

async function clickDialogButton(driver, text) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = ${activeDialogExpression()}
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(text)}
    })
    if (button === undefined || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No dialog button ${text}`)
  }
}

async function clickDialogButtonStart(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const dialog = ${activeDialogExpression()}
    if (dialog === undefined) return false
    const button = [...dialog.querySelectorAll('button')].find((node) => {
      return node.innerText.trim().startsWith(${JSON.stringify(prefix)})
    })
    if (button === undefined || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No dialog button starting with ${prefix}`)
  }
}

async function clickAddFolderTab(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.innerText.trim() === 'Add folder'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Add folder button in the picker')
  }
}

async function openDesktopPicker(context) {
  const { driver, server, width, height } = context

  await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: fakeRustScript(server.parentSecret),
  })
  await driver.setViewport(width, height)
  await driver.setSessionCookie(server.token, new URL(server.baseUrl).origin)
  await driver.navigate(`${server.baseUrl}/?e2e-desktop=1&tab=image`)
  await driver.waitFor(SHELL, WAIT_MS, 'the app shell')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar]')`,
    WAIT_MS,
    'the image workspace',
  )

  const installed = await driver.evaluate(`typeof window.__e2eRust === 'object'`)

  if (!installed) {
    throw new Error('The fake Tauri runtime did not install')
  }
}

/**
 * Minimal Tauri bridge for one document load. Commands register paths through
 * the real native-picks route, exactly as the Rust shell does.
 */
function fakeRustScript(parentSecret) {
  return `(() => {
    if (!new URLSearchParams(location.search).has('e2e-desktop')) return
    const parentSecret = ${JSON.stringify(parentSecret)}
    const runtime = {
      nextCallbackId: 1,
      nextEventId: 1,
      callbacks: new Map(),
      listeners: new Map(),
      pendingDrop: null,
      nextFiles: null,
      nextFolder: null,
    }
    async function registerPaths(paths) {
      if (paths.length === 0) return
      const response = await fetch('/api/system/native-picks', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-unplatform-ai-parent': parentSecret,
        },
        body: JSON.stringify({ paths }),
      })
      if (!response.ok) {
        throw new Error('native-picks returned ' + String(response.status))
      }
    }
    function emit(eventName, payload) {
      for (const [callbackId, name] of runtime.listeners) {
        if (name !== eventName) continue
        const callback = runtime.callbacks.get(callbackId)
        if (callback !== undefined) callback({ event: eventName, id: 1, payload })
      }
    }
    window.__e2eRust = {
      setFolder(folder) {
        runtime.nextFolder = folder
      },
      emitDrop(paths, position) {
        runtime.pendingDrop = paths
        emit('tauri://drag-drop', { paths, position })
      },
    }
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
      unregisterListener() {},
    }
    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { label: 'main' },
      },
      transformCallback(callback, once) {
        const id = runtime.nextCallbackId
        runtime.nextCallbackId += 1
        runtime.callbacks.set(id, (...args) => {
          if (once) runtime.callbacks.delete(id)
          callback(...args)
        })
        return id
      },
      unregisterCallback(id) {
        runtime.callbacks.delete(id)
      },
      convertFileSrc(filePath) {
        return filePath
      },
      async invoke(cmd, args = {}) {
        if (cmd === 'plugin:event|listen') {
          const eventId = runtime.nextEventId
          runtime.nextEventId += 1
          runtime.listeners.set(args.handler, args.event)
          return eventId
        }
        if (cmd === 'plugin:event|unlisten') return null
        if (cmd === 'claim_dropped_paths') {
          const paths = runtime.pendingDrop ?? []
          runtime.pendingDrop = null
          await registerPaths(paths)
          return paths
        }
        if (cmd === 'choose_media_files') {
          const paths = runtime.nextFiles
          runtime.nextFiles = null
          if (paths === null) return null
          await registerPaths(paths)
          return paths
        }
        if (cmd === 'choose_media_folder') {
          const folder = runtime.nextFolder
          runtime.nextFolder = null
          if (folder === null) return null
          await registerPaths([folder])
          return folder
        }
        if (cmd === 'update_info') {
          return { version: '0.0.0', installKind: 'macos', autoCheck: false, lastCheck: null }
        }
        if (cmd === 'update_check') return null
        return null
      },
    }
  })()`
}

async function nativePicksCase(context) {
  const { driver, server, width, height } = context
  const dropDir = path.join(server.storageRoot, 'e2e-native-drop')
  const pickedFolder = path.join(server.storageRoot, 'e2e-native-folder')
  const droppedFile = path.join(dropDir, 'dropped.png')

  await fs.mkdir(dropDir, { recursive: true })
  await fs.mkdir(pickedFolder, { recursive: true })
  await fs.copyFile(FIXTURE, droppedFile)
  await fs.copyFile(FIXTURE, path.join(pickedFolder, 'folder.png'))

  await openDesktopPicker(context)

  await driver.evaluate(
    `window.__e2eRust.emitDrop(${JSON.stringify([droppedFile])}, { x: ${String(
      Math.round(width / 2),
    )}, y: ${String(Math.round(height / 2))} })`,
  )
  await driver.waitFor(
    `window.__e2e.all('[data-image-references] [data-reference-id]').length === 1`,
    WAIT_MS,
    'the dropped image reference',
  )

  const realDropped = await fs.realpath(droppedFile)
  const uploads = await server.api('/api/uploads')
  const linked = uploads.find((item) => {
    return item.target === realDropped
  })

  if (linked === undefined) {
    throw new Error(`No upload linked for dropped path ${realDropped}`)
  }

  await captureDpr2({ driver, width, height, name: `native-picks-drop-${String(width)}` })

  const realFolder = await fs.realpath(pickedFolder)

  await openImagePicker(driver)
  await driver.evaluate(`window.__e2eRust.setFolder(${JSON.stringify(realFolder)})`)
  await clickAddFolderTab(driver)
  await waitForDialog(driver, 'the add folder dialog')
  await waitForDialogButtonStart(driver, 'Choose in ')
  await clickDialogButtonStart(driver, 'Choose in ')

  const folderName = path.basename(pickedFolder)

  await driver.waitFor(
    `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(
      folderName,
    )})`,
    WAIT_MS,
    'the connected folder tab',
  )
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Preview folder.png"]')`,
    WAIT_MS,
    'the connected folder preview',
  )

  const folders = await server.api('/api/folders')
  const added = folders.find((item) => {
    return item.path === realFolder
  })

  if (added === undefined) {
    throw new Error(`No folder connected for ${realFolder}`)
  }

  await captureDpr2({ driver, width, height, name: `native-picks-folder-${String(width)}` })
}

async function folderPickerCase(context) {
  const { driver, server, width, height } = context
  const homeDir = FOLDER_PICKER_HOME
  const browsedFolder = path.join(homeDir, 'photos')
  const hiddenFolder = path.join(homeDir, '.hidden-photos')
  const chosenFolder = path.join(server.storageRoot, 'e2e-chosen-photos')

  await fs.rm(homeDir, { recursive: true, force: true })
  await fs.mkdir(browsedFolder, { recursive: true })
  await fs.mkdir(hiddenFolder, { recursive: true })
  await fs.mkdir(chosenFolder, { recursive: true })
  await fs.copyFile(FIXTURE, path.join(browsedFolder, 'sample.png'))
  await fs.copyFile(FIXTURE, path.join(hiddenFolder, 'hidden.png'))
  await fs.copyFile(FIXTURE, path.join(chosenFolder, 'chosen.png'))

  await openDesktopPicker(context)
  await openImagePicker(driver)

  await clickAddFolderTab(driver)
  await waitForDialog(driver, 'the add folder dialog')
  await waitForDialogButton(driver, 'photos')
  await clickDialogButton(driver, 'photos')
  await waitForDialogButton(driver, 'Add this folder')
  await clickDialogButton(driver, 'Add this folder')

  await driver.waitFor(
    `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === 'photos')`,
    WAIT_MS,
    'the browsed folder tab',
  )
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Preview sample.png"]')`,
    WAIT_MS,
    'the browsed folder preview',
  )

  const realBrowsed = await fs.realpath(browsedFolder)
  const folders = await server.api('/api/folders')
  const browsedAdded = folders.find((item) => {
    return item.path === realBrowsed
  })

  if (browsedAdded === undefined) {
    throw new Error(`No folder connected for browsed path ${realBrowsed}`)
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `native-picks-browse-${String(width)}`,
  })

  await clickAddFolderTab(driver)
  await waitForDialog(driver, 'the add folder dialog again')
  await driver.waitFor(
    `(() => {
      const dialog = ${activeDialogExpression()}
      return dialog !== undefined && dialog.querySelector('[role="switch"]') !== null
    })()`,
    WAIT_MS,
    'the show hidden switch',
  )
  await driver.evaluate(`(() => {
    const dialog = ${activeDialogExpression()}
    const toggle = dialog.querySelector('[role="switch"]')
    if (toggle === null) return false
    toggle.click()
    return true
  })()`)
  await waitForDialogButton(driver, '.hidden-photos')
  await captureDpr2({
    driver,
    width,
    height,
    name: `native-picks-hidden-${String(width)}`,
  })

  await waitForDialogButton(driver, 'Cancel')
  await clickDialogButton(driver, 'Cancel')
  await waitForDialogGone(driver)

  await clickAddFolderTab(driver)
  await waitForDialog(driver, 'the add folder dialog for the native pick')
  const realChosen = await fs.realpath(chosenFolder)

  await driver.evaluate(`window.__e2eRust.setFolder(${JSON.stringify(realChosen)})`)
  await waitForDialogButtonStart(driver, 'Choose in ')
  await clickDialogButtonStart(driver, 'Choose in ')

  const chosenName = path.basename(chosenFolder)

  await driver.waitFor(
    `window.__e2e.all('button[aria-pressed]').some((node) => node.innerText.trim() === ${JSON.stringify(
      chosenName,
    )})`,
    WAIT_MS,
    'the natively picked folder tab',
  )
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Preview chosen.png"]')`,
    WAIT_MS,
    'the natively picked folder preview',
  )

  const picked = await server.api('/api/folders')
  const chosenAdded = picked.find((item) => {
    return item.path === realChosen
  })

  if (chosenAdded === undefined) {
    throw new Error(`No folder connected for native pick ${realChosen}`)
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `native-picks-choose-${String(width)}`,
  })

  await fs.rm(homeDir, { recursive: true, force: true })
}

export const widths = [1440]

export const globs = [
  'src/app/api/fs/browse/**',
  'src/app/api/system/native-picks/**',
  'src/features/media-picker/**',
  'src/lib/platform/**',
  'src/server/fs/browse.ts',
  'src-tauri/src/picks.rs',
]

export const nativePicksCases = [
  {
    name: 'native-picks/drop-and-folder',
    run: nativePicksCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '1' },
  },
  {
    name: 'native-picks/folder-picker',
    run: folderPickerCase,
    needsSeed: false,
    fresh: true,
    serverEnv: { HOME: FOLDER_PICKER_HOME, E2E_CAN_CHOOSE_FILES: '1' },
  },
]
