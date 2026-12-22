import fs from 'node:fs/promises'
import path from 'node:path'

import { captureDpr2, openImagePicker } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const SHELL =
  "window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')"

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
  const fixture = new URL('../../fixtures/media/sample.png', import.meta.url)

  await fs.mkdir(dropDir, { recursive: true })
  await fs.mkdir(pickedFolder, { recursive: true })
  await fs.copyFile(fixture, droppedFile)
  await fs.copyFile(fixture, path.join(pickedFolder, 'folder.png'))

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

export const widths = [1440]

export const globs = [
  'src/app/api/system/native-picks/**',
  'src/features/media-picker/**',
  'src/lib/platform/**',
  'src-tauri/src/picks.rs',
]

export const nativePicksCases = [
  {
    name: 'native-picks/drop-and-folder',
    run: nativePicksCase,
    needsSeed: false,
    fresh: true,
  },
]
