import path from 'node:path'

import sharp from 'sharp'

import { clickWhenReady, confirmDialog, gotoTab, openApp, setView } from './dom.mjs'

const WAIT_MS = 30_000

/** A graded clip renders every frame for real, so it gets more time. */
const RENDER_MS = 120_000
const POLL_MS = 100

export const EDITOR = '[data-grade-editor]'

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

export function tileOf(itemId) {
  return `#history-item-${itemId}`
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Polls the server until `read` returns something other than null.
 */
export async function pollServer(read, label) {
  const deadline = Date.now() + RENDER_MS

  while (Date.now() < deadline) {
    const value = await read()

    if (value !== null) {
      return value
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Timed out waiting for ${label}`)
}

/** Versions of an item. An item without edits has none. */
export async function versionsOf(server, recordId) {
  const stack = await server.api(`/api/edits/${recordId}`).catch(() => null)

  return stack ?? { coverId: null, versions: [] }
}

export function waitVersions(server, recordId, count) {
  return pollServer(
    async () => {
      const stack = await versionsOf(server, recordId)
      const completed = stack.versions.filter((version) => {
        return version.status === 'completed'
      })

      return completed.length === count ? stack : null
    },
    `${String(count)} versions of ${recordId}`,
  )
}

export function savedOutput(record) {
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  assert(output !== undefined, 'The seeded image has no saved output')

  return output
}

/** Average red, green and blue of a stored picture. */
export async function meanOfFile(server, file) {
  const { channels } = await sharp(path.join(server.storageRoot, file)).removeAlpha().stats()

  return channels.map((channel) => {
    return channel.mean
  })
}

/** Average red, green and blue of the live preview, or null before it paints. */
export function meanOfPreview(driver) {
  return driver.evaluate(`(() => {
    const canvas = document.querySelector('[data-grade-canvas]')
    if (canvas === null || canvas.dataset.gradePainted !== 'true') return null
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    const sum = [0, 0, 0]
    for (let index = 0; index < data.length; index += 4) {
      for (let channel = 0; channel < 3; channel += 1) sum[channel] += data[index + channel]
    }
    return sum.map((value) => value / (data.length / 4))
  })()`)
}

export function distance(left, right) {
  return Math.max(
    ...left.map((value, index) => {
      return Math.abs(value - right[index])
    }),
  )
}

/** Waits until the preview differs from `before`, then until it stops changing. */
export async function waitPreviewChange(driver, before) {
  let last = null

  return pollServer(async () => {
    const mean = await meanOfPreview(driver)
    const isSteady = mean !== null && last !== null && distance(mean, last) < 0.01

    last = mean

    return isSteady && distance(mean, before) > 1 ? mean : null
  }, 'the Grade preview to change')
}

/** Editor with a painted preview, returned as the average of the untouched picture. */
export async function waitEditor(driver) {
  await driver.waitFor(`window.__e2e.exists('${EDITOR}')`, WAIT_MS, 'the Grade editor')

  return pollServer(() => {
    return meanOfPreview(driver)
  }, 'the first Grade preview')
}

export async function openViewer(context, params) {
  const { driver } = context
  const { tab, itemId } = params

  await openApp(context)
  await gotoTab(driver, tab)
  await setView(driver, 'Grid')
  await openTile(driver, itemId)
}

export async function openTile(driver, itemId) {
  await clickWhenReady(driver, `${tileOf(itemId)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the viewer')
}

/** Opens Grade from the Tools menu of the viewer. */
export async function openGrade(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(
    `(() => {
      const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Grade')
      if (item === undefined || item.disabled) return false
      item.click()
      return true
    })()`,
    WAIT_MS,
    'a usable Grade item',
  )

  return waitEditor(driver)
}

export async function chooseLook(driver, lookId) {
  const selector = `[data-grade-look="${lookId}"]`

  await clickWhenReady(driver, selector)
  await driver.waitFor(
    `document.querySelector('${selector}').getAttribute('aria-pressed') === 'true'`,
    WAIT_MS,
    `the ${lookId} look`,
  )
}

/** Types a slider value the way a user does: click the number, type, Enter. */
export async function typeSlider(driver, label, value) {
  await clickWhenReady(driver, `[aria-label="Type ${label}"]`)
  await driver.waitFor(
    `document.activeElement?.getAttribute('aria-label') === '${label} value'`,
    WAIT_MS,
    `the ${label} field`,
  )
  await driver.type(String(value))
  await driver.pressKey('Enter')
  await waitSlider(driver, label, value)
}

export async function waitSlider(driver, label, value) {
  const slider = `document.querySelector('[data-slider-row="${label}"] [role="slider"]')`

  await driver.waitFor(
    `Number(${slider}?.getAttribute('aria-valuenow')) === ${String(value)}`,
    WAIT_MS,
    `${label} at ${String(value)}`,
  )
}

export async function applyGrade(driver) {
  await driver.waitFor(
    `document.querySelector('[data-grade-apply]')?.disabled === false`,
    WAIT_MS,
    'Apply',
  )
  await driver.click('[data-grade-apply]')
  await waitClosed(driver)
}

export async function waitClosed(driver) {
  await driver.waitFor(`!window.__e2e.exists('${EDITOR}')`, WAIT_MS, 'Grade to close')
}

export async function discardGrade(driver) {
  await driver.click('[data-grade-cancel]')
  await confirmDialog(driver, 'Discard this grade?', 'Discard')
  await waitClosed(driver)
}

/** Uploads a file through the same route as the picker. */
export async function uploadFile(server, params) {
  const { name, type, bytes } = params
  const form = new FormData()

  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  assert(response.ok, `Upload ${name}: ${String(response.status)}`)

  const items = await response.json()

  return items[0]
}
