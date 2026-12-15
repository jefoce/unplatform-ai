import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const DPR_WAIT_MS = 10_000
const PREVIEW_SETTLE_MS = 1_500
const SWITCH_BUDGET_MS = 1_000
const STORM_CLICKS = 5
const PREVIEW_POLL_MS = 40

// Strength and focus the builtin blur source starts with.
const PREVIEW_STRENGTH = 40
const PREVIEW_MAX_SIDE = 1024

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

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

/**
 * Seeds an image whose versions differ in color, so each preview hash is unique.
 */
async function seedVersions(server) {
  const record = await seedImage(server, `e2e blur preview ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const versions = [
    version({
      id: randomUUID(),
      parentId: null,
      label: 'Original',
      file: `images/${output.file}`,
      width: output.width,
      height: output.height,
    }),
  ]

  await fs.mkdir(dir, { recursive: true })

  for (let index = 1; index <= STORM_CLICKS; index += 1) {
    const id = randomUUID()
    const file = `${id}.png`

    await solidPng(path.join(dir, file), output, {
      r: 30 * index,
      g: 200 - 30 * index,
      b: 40 * index,
    })
    versions.push(
      version({
        id,
        parentId: versions[index - 1].id,
        label: `Upscale ${String(index)}x`,
        file: `edits/${record.id}/${file}`,
        width: output.width,
        height: output.height,
      }),
    )
  }

  const coverId = versions[0].id

  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({ recordId: record.id, coverId, versions }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })

  return { record, outputId: output.id, coverId, ids: versions.map((entry) => entry.id) }
}

async function clickPoint(driver, point) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    clickCount: 1,
  })
}

async function openBlur(driver) {
  await driver.mouseClick('[role="dialog"] [aria-label="Tools"]')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const point = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((entry) => entry.innerText.trim() === 'Blur background')
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('The Tools menu has no Blur background item')
  }

  await clickPoint(driver, point)
  await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
}

/**
 * Switches the viewed version with the keyboard, so the open panel stays put.
 */
async function switchVersion(driver, versionId) {
  await driver.focus(`[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]`)
  await driver.pressKey('Enter')
}

async function previewOf(driver) {
  return driver.evaluate(`(() => {
    const nodes = document.querySelectorAll('[data-blur-preview]')
    if (nodes.length === 0) return { count: 0, hash: null }
    const src = nodes[0].getAttribute('src') ?? ''
    let hash = 2166136261
    for (let index = 0; index < src.length; index += 1) {
      hash ^= src.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    return { count: nodes.length, hash: (hash >>> 0).toString(16) + ':' + String(src.length) }
  })()`)
}

function previewHash(src) {
  let hash = 2166136261

  for (let index = 0; index < src.length; index += 1) {
    hash ^= src.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return `${(hash >>> 0).toString(16)}:${String(src.length)}`
}

/**
 * A late preview for a version the user left must never paint over the final one.
 */
async function blurVersionPreview(context) {
  const { driver, server, width, height } = context
  const seeded = await seedVersions(server)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${seeded.outputId} [role="button"]`)})`,
      WAIT_MS,
      'the seeded history tile',
    )

    await driver.mouseClick(`#history-item-${seeded.outputId} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
    await driver.waitFor(
      `window.__e2e.all('[role="dialog"] [data-edit-version]').length === ${String(seeded.ids.length)}`,
      WAIT_MS,
      'the version rows',
    )

    // The dialog opens without a viewed version, so select the cover first.
    await switchVersion(driver, seeded.coverId)
    await driver.waitFor(
      `document.querySelector('[role="dialog"] [data-version-stage]')?.getAttribute('data-version-stage') === ${JSON.stringify(seeded.coverId)}`,
      WAIT_MS,
      'the cover version on stage',
    )

    await openBlur(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-blur-preview]')`,
      WAIT_MS,
      'the first version preview',
    )

    const finalId = seeded.ids[seeded.ids.length - 1]
    const switchIds = seeded.ids.slice(seeded.ids.length - STORM_CLICKS)
    const startedAt = Date.now()

    for (const versionId of switchIds) {
      await switchVersion(driver, versionId)
    }

    const switchingMs = Date.now() - startedAt

    if (switchingMs >= SWITCH_BUDGET_MS) {
      throw new Error(`Switching took ${String(switchingMs)}ms, over the 1s budget`)
    }

    if (!(await driver.evaluate(`window.__e2e.exists('[data-blur-panel]')`))) {
      throw new Error('The Blur panel closed while switching versions')
    }

    // The throttled renderer can still be committing the last key when the loop
    // returns, so wait for the final version to reach the stage first.
    await driver.waitFor(
      `document.querySelector('[role="dialog"] [data-version-stage]')?.getAttribute('data-version-stage') === ${JSON.stringify(finalId)}`,
      WAIT_MS,
      'the final version on stage',
    )

    // The expected request waits the same artificial delay and renders the
    // final key on the one local tool slot. Start the settle clock after it
    // returns so the poll window covers the preview commit and paint.
    const expected = await server.api('/api/tools/blur-preview', {
      method: 'POST',
      body: JSON.stringify({
        recordId: seeded.record.id,
        versionId: finalId,
        strength: PREVIEW_STRENGTH,
        maxSide: PREVIEW_MAX_SIDE,
      }),
    })
    const expectedHash = previewHash(expected.image)
    const deadline = Date.now() + PREVIEW_SETTLE_MS
    let seen = { count: 0, hash: null }

    while (Date.now() < deadline) {
      seen = await previewOf(driver)

      if (seen.count > 1) {
        throw new Error(`More than one preview is shown: ${JSON.stringify(seen)}`)
      }

      if (seen.count === 1 && seen.hash !== expectedHash) {
        throw new Error(
          `The preview does not match the final version: ${JSON.stringify(seen)}, expected ${expectedHash}`,
        )
      }

      if (seen.count === 1 && seen.hash === expectedHash) {
        break
      }

      await delay(PREVIEW_POLL_MS)
    }

    if (seen.count !== 1 || seen.hash !== expectedHash) {
      throw new Error(
        `The final version preview never settled: ${JSON.stringify(seen)}, expected ${expectedHash}`,
      )
    }

    await driver.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 2,
      mobile: false,
    })
    await driver.waitFor(`window.devicePixelRatio === 2`, DPR_WAIT_MS, 'the DPR 2 viewport')

    const shot = await driver.captureScreenshot('blur-version-preview')

    console.log(`# screenshot ${shot}`)
    console.log(
      `blur preview version switch: ${String(switchIds.length)} switches in ${String(switchingMs)}ms, one preview matched ${finalId}`,
    )
  } finally {
    await driver.send('Emulation.clearDeviceMetricsOverride').catch(() => null)
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = [
  'src/features/tools/use-blur-preview.ts',
  'src/features/tools/blur-preview-store.ts',
  'src/lib/fetcher.ts',
]

export const blurVersionPreviewCases = [
  {
    name: 'blur/preview-version-switch',
    run: blurVersionPreview,
    serverEnv: { E2E_BLUR_PREVIEW_DELAY_MS: '800' },
  },
]
