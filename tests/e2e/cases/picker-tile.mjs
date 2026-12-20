import fs from 'node:fs/promises'

import sharp from 'sharp'

import { captureDpr2, gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const AUDIO = await fs.readFile(new URL('../../fixtures/media/sample.mp3', import.meta.url))
const PROGRESS_PNG = await sharp(Buffer.alloc(200 * 200 * 3, 90), {
  raw: { width: 200, height: 200, channels: 3 },
})
  .png({ compressionLevel: 0 })
  .toBuffer()
const PROGRESS_IMAGE_BASE64 = PROGRESS_PNG.toString('base64')

async function uploadFile(params) {
  const { server, name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }
}

async function openReferencePicker(driver) {
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    10_000,
    'the video references box',
  )
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.getAttribute('aria-label') === 'Add references' || node.innerText.trim().startsWith('Add references')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No add references control')
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Close picker"]')`,
    15_000,
    'the references picker',
  )
}

async function waitForStableAddFolder(driver) {
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Add folder')
      if (!(button instanceof HTMLElement)) {
        window.__pickerAddFolderRect = null
        return false
      }
      const rect = button.getBoundingClientRect()
      const next = [rect.left, rect.top, rect.right, rect.bottom].join(',')
      const isStable = window.__pickerAddFolderRect === next
      window.__pickerAddFolderRect = next
      return isStable
    })()`,
    10_000,
    'the Add folder button',
  )
}

function waitForCapabilitiesResponse(driver) {
  return new Promise((resolve, reject) => {
    let requestId = null
    let offResponse = () => {}
    let offFinished = () => {}

    function cleanup() {
      clearTimeout(timeout)
      offResponse()
      offFinished()
    }

    const timeout = setTimeout(() => {
      cleanup()
      reject(new Error('Timed out waiting for the capabilities response'))
    }, 15_000)

    offResponse = driver.on('Network.responseReceived', (params) => {
      const url = params.response?.url ?? ''

      if (requestId === null && url.includes('/api/system/capabilities')) {
        requestId = params.requestId
      }
    })
    offFinished = driver.on('Network.loadingFinished', (params) => {
      if (requestId === null || params.requestId !== requestId) {
        return
      }

      cleanup()
      driver
        .send('Network.getResponseBody', { requestId })
        .then((result) => {
          resolve(JSON.parse(result.body))
        })
        .catch((error) => {
          reject(error)
        })
    })
  })
}

async function readTabFit(driver) {
  return driver.evaluate(`(() => {
    const uploads = window.__e2e.all('[data-picker-tab]').find((node) => {
      return node.getAttribute('data-picker-tab') === 'uploads'
    })
    if (!(uploads instanceof HTMLElement)) return null
    const row = uploads.parentElement
    if (!(row instanceof HTMLElement)) return null
    const bar = row.parentElement
    if (!(bar instanceof HTMLElement)) return null
    const barRect = bar.getBoundingClientRect()
    const rowRect = row.getBoundingClientRect()
    const labels = ['Uploads', 'Image generations', 'Video generations', 'Liked']
    const tabs = labels.map((label) => {
      const button = window.__e2e.all('button').find((node) => {
        return node.innerText.trim() === label && bar.contains(node)
      })
      if (!(button instanceof HTMLElement)) return { label, missing: true }
      const rect = button.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(button)
      const text = range.getBoundingClientRect()
      return {
        label,
        left: rect.left,
        right: rect.right,
        textLeft: text.left,
        textRight: text.right,
        scrollWidth: button.scrollWidth,
        clientWidth: button.clientWidth,
      }
    })
    return {
      barLeft: barRect.left,
      barRight: barRect.right,
      rowLeft: rowRect.left,
      rowRight: rowRect.right,
      rowScrollLeft: row.scrollLeft,
      tabs,
    }
  })()`)
}

function assertTabFit(tabFit, label) {
  if (tabFit === null) {
    throw new Error('The picker tab row is missing')
  }

  console.log(`# picker tabs ${label} ${JSON.stringify(tabFit)}`)

  if (tabFit.rowScrollLeft !== 0) {
    throw new Error(`The picker tab row scrolled at rest: ${JSON.stringify(tabFit)}`)
  }

  for (const tab of tabFit.tabs) {
    if (tab.missing) {
      throw new Error(`The picker tab is missing: ${JSON.stringify(tab)}`)
    }

    if (
      tab.left < tabFit.rowLeft - 0.5 ||
      tab.right > tabFit.rowRight + 0.5 ||
      tab.left < tabFit.barLeft - 0.5 ||
      tab.right > tabFit.barRight + 0.5 ||
      tab.textLeft < tab.left - 0.5 ||
      tab.textRight > tab.right + 0.5 ||
      tab.textRight > tabFit.rowRight + 0.5 ||
      tab.scrollWidth > tab.clientWidth + 1
    ) {
      throw new Error(`The picker tab ${tab.label} is clipped: ${JSON.stringify(tab)}`)
    }
  }
}

function iconExpression(label) {
  const selector = `[aria-label="Preview ${label}"]`

  return `(() => {
    const button = document.querySelector(${JSON.stringify(selector)})
    if (button === null) return null
    const icon = button.querySelector('svg')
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

async function pickerTileCase(context) {
  const { driver, server, width } = context

  await uploadFile({ server, name: 'picker.png', type: 'image/png', bytes: IMAGE })
  await uploadFile({ server, name: 'picker.mp4', type: 'video/mp4', bytes: VIDEO })
  await uploadFile({ server, name: 'picker.mp3', type: 'audio/mpeg', bytes: AUDIO })

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await openReferencePicker(driver)
  await waitForStableAddFolder(driver)

  const addFolderFit = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Add folder')
    if (!(button instanceof HTMLElement)) return null
    const bar = button.parentElement
    if (!(bar instanceof HTMLElement)) return null
    const rect = button.getBoundingClientRect()
    const barRect = bar.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(button)
    const text = range.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      barLeft: barRect.left,
      barRight: barRect.right,
      barTop: barRect.top,
      barBottom: barRect.bottom,
      textLeft: text.left,
      textRight: text.right,
      scrollWidth: button.scrollWidth,
      clientWidth: button.clientWidth,
    }
  })()`)

  if (addFolderFit === null) {
    throw new Error('The Add folder button is missing')
  }

  if (
    addFolderFit.left < addFolderFit.barLeft - 0.5 ||
    addFolderFit.right > addFolderFit.barRight + 0.5 ||
    addFolderFit.top < addFolderFit.barTop - 0.5 ||
    addFolderFit.bottom > addFolderFit.barBottom + 0.5
  ) {
    throw new Error(`The Add folder button leaves the tab bar: ${JSON.stringify(addFolderFit)}`)
  }

  if (
    addFolderFit.textLeft < addFolderFit.left - 0.5 ||
    addFolderFit.textRight > addFolderFit.right + 0.5 ||
    addFolderFit.scrollWidth > addFolderFit.clientWidth + 1
  ) {
    throw new Error(`The Add folder text is clipped: ${JSON.stringify(addFolderFit)}`)
  }

  const tabFit = await readTabFit(driver)
  assertTabFit(tabFit, String(width))

  for (const name of ['picker.png', 'picker.mp4', 'picker.mp3']) {
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[aria-label="Preview ${name}"]`)})`,
      15_000,
      `the ${name} preview control`,
    )
  }

  const deleteCounts = await driver.evaluate(`(() => {
    return window.__e2e.all('[data-upload-id]').map((tile) => {
      return tile.querySelectorAll('[aria-label="Delete upload"]').length
    })
  })()`)

  if (deleteCounts.length < 3 || deleteCounts.some((count) => count !== 1)) {
    throw new Error(`Delete controls per tile ${JSON.stringify(deleteCounts)}, expected one each`)
  }

  await driver.hover('[aria-label="picker.png"]')
  await driver.waitFor(
    `Number(getComputedStyle(document.querySelector('[aria-label="Preview picker.png"]')).opacity) > 0.9`,
    10_000,
    'the revealed picker preview',
  )

  const before = await driver.evaluate(iconExpression('picker.png'))

  if (before === null) {
    throw new Error('No picker preview icon')
  }

  await driver.hover('[aria-label="Preview picker.png"]')
  await new Promise((resolve) => {
    setTimeout(resolve, 150)
  })

  const after = await driver.evaluate(iconExpression('picker.png'))

  if (after === null || !sameBox(before, after)) {
    throw new Error(`Picker icon moved ${JSON.stringify(before)} -> ${JSON.stringify(after)}`)
  }

  console.log(
    `# picker icon ${String(width)} before ${JSON.stringify(before)} after ${JSON.stringify(after)}`,
  )
  console.log(`# screenshot ${await driver.captureScreenshot(`picker-tile-${String(width)}`)}`)

  await driver.clickLabel('Preview picker.mp3')
  await driver.waitFor(`window.__e2e.exists('[aria-label="Close"]')`, 15_000, 'the audio preview')
}

async function noChooserCase(context) {
  const { driver, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  const capabilitiesResponse = waitForCapabilitiesResponse(driver)
  await openReferencePicker(driver)

  const capabilities = await capabilitiesResponse

  if (capabilities.chooseFiles !== false) {
    throw new Error(
      `The file chooser capability should be off: ${JSON.stringify(capabilities.chooseFiles)}`,
    )
  }

  await driver.waitFor(
    `(() => {
      if (!window.__e2e.exists('[data-landmark="picker-content"]')) return false
      const labels = ['Uploads', 'Image generations', 'Video generations', 'Liked']
      const tabs = window.__e2e.all('[data-picker-tab]')
      return labels.every((label) => {
        return tabs.some((node) => {
          return node.innerText.trim() === label
        })
      })
    })()`,
    15_000,
    'the picker tabs without a file chooser',
  )

  const hasAddFolder = await driver.evaluate(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Add folder')`,
  )

  if (hasAddFolder) {
    throw new Error('The Add folder button is visible without a file chooser')
  }

  const tabFit = await readTabFit(driver)
  assertTabFit(tabFit, `${String(width)} no-chooser`)
}

const NO_CHOOSER_CAPABILITIES = `(() => {
  const original = window.fetch
  window.fetch = async (...args) => {
    const response = await original(...args)
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? ''
    if (!String(url).includes('/api/system/capabilities')) return response
    const data = await response.clone().json()
    return new Response(JSON.stringify({ ...data, chooseFiles: false, chooseFolder: false }), {
      status: response.status,
      headers: { 'content-type': 'application/json' },
    })
  }
})()`

async function uploadProgressCase(context) {
  const { driver, width, height } = context

  await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: NO_CHOOSER_CAPABILITIES,
  })
  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await openReferencePicker(driver)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Upload file"]')`,
    15_000,
    'the upload file input',
  )
  await driver.send('Network.enable')
  await driver.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: 60_000,
  })

  try {
    await driver.evaluate(`(() => {
      const binary = atob(${JSON.stringify(PROGRESS_IMAGE_BASE64)})
      const buffer = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) buffer[index] = binary.charCodeAt(index)
      const file = new File([buffer], 'slow-upload.png', { type: 'image/png' })
      const transfer = new DataTransfer()
      transfer.items.add(file)
      const input = document.querySelector('[aria-label="Upload file"]')
      if (input === null) throw new Error('No upload file input')
      input.files = transfer.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await driver.waitFor(
      `window.__e2e.all('button').some((node) => node.innerText.trim().startsWith('Uploading '))`,
      10_000,
      'the uploading label',
    )
    const uploadState = await driver.evaluate(`({
      hasEmptyLabel: document.body.innerText.includes('No uploads yet'),
      hasUploadingTile: window.__e2e.all('button').some((node) => node.innerText.trim().startsWith('Uploading ')),
    })`)

    if (uploadState.hasEmptyLabel || !uploadState.hasUploadingTile) {
      throw new Error(`The uploading grid state is wrong: ${JSON.stringify(uploadState)}`)
    }

    await captureDpr2({ driver, width, height, name: `upload-progress-${String(width)}` })
  } finally {
    await driver.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    })
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Preview slow-upload.png"]')`,
    20_000,
    'the uploaded picker tile',
  )
}

export const widths = [1440, 2560]

export const globs = ['src/features/media-picker/**']

export const pickerTileCases = [
  {
    name: 'picker-tile/actions',
    run: pickerTileCase,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '1' },
  },
  {
    name: 'picker-tile/no-chooser',
    run: noChooserCase,
    needsSeed: false,
    serverEnv: { E2E_CAN_CHOOSE_FILES: '0' },
  },
  {
    name: 'picker-tile/upload-progress',
    run: uploadProgressCase,
    needsSeed: false,
    fresh: true,
  },
]
