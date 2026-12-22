import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { TEMP_BASE } from '../lib/cdp.mjs'
import {
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  replacePrompt,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  openMaskPicker,
  paintMaskStroke,
  selectLocalImageModel,
} from '../lib/mask.mjs'
import { readImagePage, seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)
const UPLOAD_SOURCE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'mask-guide',
  'source.png',
)

async function buildUploadModelFixture() {
  const dir = await fs.mkdtemp(path.join(TEMP_BASE, 'mask-upload-'))
  const { data, info } = await sharp(await fs.readFile(UPLOAD_SOURCE))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = Math.round((data[offset] ?? 0) * 0.72)
    data[offset + 1] = Math.round((data[offset + 1] ?? 0) * 0.72)
    data[offset + 2] = Math.round((data[offset + 2] ?? 0) * 0.72)
  }

  const file = path.join(dir, 'aligned-model.png')

  await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toFile(file)

  return { data, file, width: info.width, height: info.height }
}

const UPLOAD_MODEL = await buildUploadModelFixture()

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Saves a DPR 2 viewport screenshot and restores the shard viewport.
 */
async function captureDpr2(params) {
  const { driver, width, height, name } = params

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
  await driver.setViewport(width, height)
}

async function domCardCount(driver) {
  return driver.evaluate(`document.querySelectorAll('[data-landmark="history-tile"]').length`)
}

async function waitForSourceStatus(driver, recordId, label) {
  await driver.waitFor(
    `(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(recordId))})
      const pill = tile?.querySelector('[data-status-label]')
      return pill !== undefined && pill !== null && pill.textContent.trim() === ${JSON.stringify(label)}
    })()`,
    WAIT_MS,
    `the source card to read ${label}`,
  )
}

async function newMaskRun(server, sourceId, known) {
  const page = await readImagePage(server)

  return (page.items ?? []).find((record) => {
    return record.attachedTo?.recordId === sourceId && !known.has(record.id)
  })
}

async function waitForMaskRun(server, sourceId, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const run = await newMaskRun(server, sourceId, known)

    if (run !== undefined) {
      return run
    }

    await sleep(250)
  }

  throw new Error('No new mask run appeared')
}

function tileSelector(id) {
  return `[data-demo-record="${id}"]`
}

async function readStack(server, recordId) {
  return server.api(`/api/edits/${recordId}`)
}

async function maskVersionsOf(server, recordId) {
  const stack = await readStack(server, recordId)

  return (stack.versions ?? []).filter((version) => {
    return version.label === 'Mask edit' && version.hidden !== true
  })
}

async function fullOutputOf(server, recordId) {
  const stack = await readStack(server, recordId)

  return (stack.versions ?? []).find((version) => {
    return version.hidden === true
  })
}

async function waitForNewMaskVersion(server, recordId, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const version = (await maskVersionsOf(server, recordId)).find((entry) => {
      return !known.has(entry.id)
    })

    if (version !== undefined) {
      return version
    }

    await sleep(250)
  }

  throw new Error('No Mask edit version appeared on the source record')
}

async function seedImageWithVersion(server, prompt) {
  const record = await seedImage(server, prompt)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return { ...record, versionId }
}

async function addSeedVersion(server, seeded) {
  const file = path.join(server.storageRoot, 'edits', seeded.id, 'stack.json')
  const stack = JSON.parse(await fs.readFile(file, 'utf8'))
  const original = stack.versions[0]

  stack.versions.push({
    id: randomUUID(),
    parentId: seeded.versionId,
    toolId: 'upscale',
    file: original.file,
    width: original.width,
    height: original.height,
    hasAlpha: false,
    label: 'Upscale',
    createdAt: new Date().toISOString(),
    status: 'completed',
  })

  await fs.writeFile(file, JSON.stringify(stack))
  await server.api(`/api/edits/${seeded.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: seeded.versionId }),
  })
}

async function openSourceTile(driver, recordId) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileSelector(recordId))})`,
    WAIT_MS,
    `the source card ${recordId}`,
  )

  const opened = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector(recordId))})
    if (tile === null || tile === undefined) return false
    tile.click()
    return true
  })()`)

  if (!opened) {
    throw new Error(`The source card ${recordId} did not open`)
  }

  await driver.waitFor(
    `document.querySelector('[data-edit-strip]') !== null`,
    WAIT_MS,
    'the viewer version strip',
  )
}

async function clickReadyToastOpen(driver) {
  const clicked = await driver.evaluate(`(() => {
    const toast = [...document.querySelectorAll('[data-sonner-toast]')].find((node) => {
      return (node.textContent ?? '').includes('Mask edit ready')
    })
    if (toast === null || toast === undefined) return false
    const button = [...toast.querySelectorAll('button')].find((node) => {
      return (node.textContent ?? '').trim() === 'Open'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The mask ready toast had no Open button')
  }
}

async function clickRunControl(driver, runId, labelPrefix) {
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(`[data-edit-run="${runId}"]`)})
    if (row === null || row === undefined) return false
    const button = [...row.querySelectorAll('button')].find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(labelPrefix)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The run ${runId} has no ${labelPrefix} control`)
  }
}

async function maskRunCardCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e mask run card')

  await addSeedVersion(server, record)

  const knownRuns = new Set()

  try {
    await openMaskOnGeneration(context, '[slow] mask run card')
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)

    const cardsBefore = await domCardCount(driver)

    // The painted area has no reference, so it needs a description first.
    await fillMaskAreaText(driver, 'make it natural')

    await clickGenerate(driver)

    const firstRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(firstRun.id)

    await waitForSourceStatus(driver, record.id, 'Generating')

    if ((await domCardCount(driver)) !== cardsBefore) {
      throw new Error('The running mask run added a History card')
    }

    if (
      await driver.evaluate(`window.__e2e.exists(${JSON.stringify(tileSelector(firstRun.id))})`)
    ) {
      throw new Error('The running mask run drew its own card')
    }

    const runningBadge = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
      if (tile === null) return null
      const badge = tile.querySelector('[data-edit-badge]')
      const pill = tile.querySelector('[data-run-badge]') ?? tile.querySelector('[data-status-label]')
      if (badge === null || pill === null) return null
      const tileRect = tile.getBoundingClientRect()
      const badgeRect = badge.getBoundingClientRect()
      const pillRect = pill.getBoundingClientRect()
      return {
        text: badge.innerText.trim(),
        label: badge.getAttribute('aria-label'),
        isTopLeft:
          badgeRect.x - tileRect.x < tileRect.width / 2 &&
          badgeRect.y - tileRect.y < tileRect.height / 2,
        isClear:
          badgeRect.right <= pillRect.left ||
          pillRect.right <= badgeRect.left ||
          badgeRect.bottom <= pillRect.top ||
          pillRect.bottom <= badgeRect.top,
      }
    })()`)

    if (runningBadge === null) {
      throw new Error('The running source card has no versions badge')
    }

    if (runningBadge.text !== '2' || runningBadge.label !== '2 versions') {
      throw new Error(`The running versions badge is ${JSON.stringify(runningBadge)}`)
    }

    if (!runningBadge.isTopLeft || !runningBadge.isClear) {
      throw new Error(`The running versions badge is placed wrong: ${JSON.stringify(runningBadge)}`)
    }

    const runningRow = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
      const overlay = tile?.querySelector('[data-mask-run="running"]')
      if (overlay === null || overlay === undefined) return null
      const row = overlay.querySelector('[data-run-row]')
      const pill = overlay.querySelector('[data-status-pill]')
      const cancel = overlay.querySelector('[data-grace-cancel]')
      const price = overlay.querySelector('[data-run-price]')
      if (row === null || pill === null || cancel === null || price === null) return null
      const overlayRect = overlay.getBoundingClientRect()
      const rowRect = row.getBoundingClientRect()
      const pillRect = pill.getBoundingClientRect()
      const cancelRect = cancel.getBoundingClientRect()
      const priceRect = price.getBoundingClientRect()
      return {
        insetLeft: Math.round(pillRect.left - overlayRect.left),
        insetRight: Math.round(overlayRect.right - rowRect.right),
        cancelGap: Math.round(rowRect.right - cancelRect.right),
        isSameHeight: Math.round(pillRect.height) === Math.round(cancelRect.height),
        isSameRow: Math.abs(pillRect.top - cancelRect.top) <= 1,
        isPriceAbove: priceRect.bottom <= pillRect.top,
        isPriceAligned: Math.round(priceRect.left - pillRect.left) === 0,
        priceText: price.innerText.trim(),
      }
    })()`)

    if (runningRow === null) {
      throw new Error('The running mask card has no bottom row')
    }

    if (runningRow.insetLeft !== 16 || runningRow.insetRight !== 16) {
      throw new Error(`The running row inset is ${JSON.stringify(runningRow)}`)
    }

    if (runningRow.cancelGap !== 0) {
      throw new Error(`The cancel pill is not pushed right: ${JSON.stringify(runningRow)}`)
    }

    if (!runningRow.isSameHeight || !runningRow.isSameRow) {
      throw new Error(`The cancel pill leaves the pill row: ${JSON.stringify(runningRow)}`)
    }

    if (!runningRow.isPriceAbove || !runningRow.isPriceAligned) {
      throw new Error(`The price is not above the pill: ${JSON.stringify(runningRow)}`)
    }

    const runningLook = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
      const overlay = tile?.querySelector('[data-mask-run="running"]')
      if (overlay === null || overlay === undefined) return null
      return {
        hasRing: overlay.querySelector('[data-pending-effect] [data-tone="accent"]') !== null,
        hasCover: overlay.querySelector('img') !== null,
        hasAccentBorder: overlay.className.split(' ').includes('border-accent'),
      }
    })()`)

    if (runningLook === null) {
      throw new Error('The running mask card has no overlay')
    }

    if (!runningLook.hasRing || runningLook.hasCover || runningLook.hasAccentBorder) {
      throw new Error(`The running mask card look is ${JSON.stringify(runningLook)}`)
    }

    const graceOpacity = () => {
      return driver.evaluate(`(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        const cancel = tile?.querySelector('[data-mask-run="running"] [data-grace-cancel]')
        if (cancel === null || cancel === undefined) return null
        return Number.parseFloat(getComputedStyle(cancel).opacity)
      })()`)
    }

    const opacityBefore = await graceOpacity()

    if (opacityBefore === null) {
      throw new Error('The running mask card has no grace cancel')
    }

    await sleep(500)

    const opacityAfter = await graceOpacity()

    if (opacityAfter === null || opacityAfter >= opacityBefore) {
      throw new Error(
        `The grace cancel did not fade: ${String(opacityBefore)} -> ${String(opacityAfter)}`,
      )
    }

    // The 5 s grace keeps Cancel for the DPR2 capture below. That the pill
    // drops at grace end is covered by the cancel-window case.
    const stillShown = await graceOpacity()

    if (stillShown === null) {
      throw new Error('The grace cancel left before the DPR2 capture')
    }

    const approxCount = (runningRow.priceText.match(/≈/g) ?? []).length

    if (
      !runningRow.priceText.startsWith('≈ $') ||
      runningRow.priceText.includes('≈ ≈') ||
      approxCount !== 1
    ) {
      throw new Error(`The running price reads ${JSON.stringify(runningRow.priceText)}`)
    }

    console.log(`# mask run card ${JSON.stringify(runningRow)}`)

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: `mask-run-card-running-${String(context.width)}`,
    })

    // Cancel from the run row in the viewer, then confirm the card returns to normal.
    await openSourceTile(driver, record.id)
    await clickRunControl(driver, firstRun.id, 'Cancel')

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`[data-edit-run="${firstRun.id}"]`)})`,
      WAIT_MS,
      'the cancelled mask run row',
    )

    await driver.pressKey('Escape')
    await driver.waitFor(`!window.__e2e.exists('[data-edit-strip]')`, WAIT_MS, 'the closed viewer')

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        return tile?.querySelector('[data-status-label]') === null
      })()`,
      WAIT_MS,
      'the source card back to idle',
    )

    // A second run succeeds and the source cover becomes the mask version.
    await clickGenerate(driver)

    const secondRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(secondRun.id)

    await waitForSourceStatus(driver, record.id, 'Generating')

    const knownVersions = new Set(
      (await maskVersionsOf(server, record.id)).map((version) => {
        return version.id
      }),
    )

    const version = await waitForNewMaskVersion(server, record.id, knownVersions)

    await driver.waitFor(
      `document.body.innerText.includes('Mask edit ready')`,
      WAIT_MS,
      'the mask ready toast',
    )

    await clickReadyToastOpen(driver)
    await driver.waitFor(
      `document.querySelector('[data-version-stage="${version.id}"]') !== null`,
      WAIT_MS,
      'the viewer on the new mask version',
    )
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-version-stage]')`,
      WAIT_MS,
      'the closed viewer',
    )

    const stack = await readStack(server, record.id)

    if (stack.coverId !== version.id) {
      throw new Error(`The source cover is ${stack.coverId}, wanted ${version.id}`)
    }

    const fullOutput = await fullOutputOf(server, record.id)

    if (fullOutput === undefined || fullOutput.parentId !== version.id) {
      throw new Error('The Mask edit has no Raw model output child')
    }

    if ((await domCardCount(driver)) !== cardsBefore) {
      throw new Error('The finished mask run left a History card')
    }

    const badge = await driver.evaluate(
      `document.querySelector(${JSON.stringify(tileSelector(record.id))})?.querySelector('[data-edit-badge]')?.innerText.trim() ?? ''`,
    )

    if (badge !== String(stack.versions.length)) {
      throw new Error(`The versions badge is ${badge}, wanted ${String(stack.versions.length)}`)
    }

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: `mask-run-card-done-${String(context.width)}`,
    })

    await openSourceTile(driver, record.id)
    await driver.waitFor(
      `document.querySelector('[data-edit-version="${fullOutput.id}"][data-edit-child="true"]') !== null`,
      WAIT_MS,
      'the Raw model output child row',
    )

    await driver.waitFor(
      `!document.body.innerText.includes('Show raw model output')`,
      WAIT_MS,
      'no full output toggle',
    )

    await driver.pressKey('Escape')

    // A third run with [fail] marks the source card and leaves no version row.
    await replacePrompt(driver, 'Area 1 (subject): [fail] mask run card')
    await driver.waitForIdle()

    const versionsBeforeFail = (await maskVersionsOf(server, record.id)).length
    await clickGenerate(driver)

    const failedRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(failedRun.id)

    await waitForSourceStatus(driver, record.id, 'Failed')

    if ((await maskVersionsOf(server, record.id)).length !== versionsBeforeFail) {
      throw new Error('The failed mask run wrote a version row')
    }

    if ((await domCardCount(driver)) !== cardsBefore) {
      throw new Error('The failed mask run drew its own card')
    }

    await openSourceTile(driver, record.id)

    await driver.waitFor(
      `(() => {
        const row = document.querySelector(${JSON.stringify(`[data-edit-run="${failedRun.id}"]`)})
        if (row === null) return false
        const labels = [...row.querySelectorAll('button')].map((node) => node.getAttribute('aria-label') ?? '')
        return labels.some((label) => label.startsWith('Retry')) && labels.some((label) => label.startsWith('Dismiss'))
      })()`,
      WAIT_MS,
      'the failed mask run row with Retry and Dismiss',
    )

    await clickRunControl(driver, failedRun.id, 'Dismiss')

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`[data-edit-run="${failedRun.id}"]`)})`,
      WAIT_MS,
      'the dismissed failed run row',
    )

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-edit-strip]')`,
      WAIT_MS,
      'the closed viewer after dismiss',
    )

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        return tile?.querySelector('[data-status-label]') === null
      })()`,
      WAIT_MS,
      'the source card after dismissing the failure',
    )

    // The Raw model output is a real numbered version right after its Mask edit.
    await openSourceTile(driver, record.id)

    const labels = await driver.evaluate(`(() => {
      const mask = document.querySelector(${JSON.stringify(`[data-edit-version="${version.id}"]`)})?.innerText ?? ''
      const fullRow = document.querySelector(${JSON.stringify(`[data-edit-version="${fullOutput.id}"]`)})
      const full = fullRow?.innerText ?? ''
      return { mask, full, isChild: fullRow?.getAttribute('data-edit-child') }
    })()`)

    const maskNumber = Number((labels.mask.match(/V(\d+)/) ?? [])[1])
    const fullNumber = Number((labels.full.match(/V(\d+)/) ?? [])[1])

    if (fullNumber !== maskNumber + 1) {
      throw new Error(
        `Raw model output is V${String(fullNumber)}, wanted V${String(maskNumber + 1)}`,
      )
    }

    if (labels.isChild !== 'true') {
      throw new Error('The Raw model output is not an indented child row')
    }

    await driver.click(
      `[data-edit-version="${fullOutput.id}"] button[aria-label^="Set "][aria-label$=" as cover"]`,
    )
    await driver.waitFor(
      `document.querySelector('[data-edit-version="${fullOutput.id}"][data-edit-cover="true"]') !== null`,
      WAIT_MS,
      'the Raw model output as cover',
    )

    if ((await readStack(server, record.id)).coverId !== fullOutput.id) {
      throw new Error('The Raw model output cover did not reach the stack')
    }

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-edit-strip]')`,
      WAIT_MS,
      'the closed viewer after the cover change',
    )
  } finally {
    await deleteRecord(server, record.id)
  }
}

async function seedMaskUpload(server) {
  const bytes = await fs.readFile(new URL('../../fixtures/mask-guide/source.png', import.meta.url))
  const form = new FormData()

  form.append(
    'file',
    new Blob([bytes], { type: 'image/png' }),
    `mask-run-upload-${randomUUID()}.png`,
  )

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload failed: ${String(response.status)}`)
  }

  const [item] = await response.json()

  return item
}

async function waitForTerminalRecord(server, prompt) {
  const deadline = Date.now() + WAIT_MS
  let seen = []

  while (Date.now() < deadline) {
    const page = await readImagePage(server)
    const items = page.items ?? []
    const record = items.find((entry) => {
      return (entry.input?.prompt ?? '').includes(prompt)
    })

    if (record !== undefined && (record.status === 'completed' || record.status === 'failed')) {
      return record
    }

    seen = items.map((entry) => {
      return `${entry.id}:${entry.status}:${entry.input?.prompt ?? ''}`
    })
    await sleep(250)
  }

  throw new Error(`No finished mask record for ${prompt}: ${seen.join(' | ')}`)
}

async function readRawImage(file) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
}

async function runUploadMaskCase(context, prompt, verify) {
  const { driver, server } = context
  const upload = await seedMaskUpload(server)
  const uploadTile = `[data-upload-id="${upload.id}"]`

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, prompt)
    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(uploadTile)})`,
      15_000,
      'the seeded upload tile for the mask primary',
    )
    await driver.click(`${uploadTile} button[aria-pressed]`)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      10_000,
      'the upload mask reference card',
    )

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor',
    )

    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')

    const before = await domCardCount(driver)

    await clickGenerate(driver)

    await driver.waitFor(
      `document.querySelectorAll('[data-landmark="history-tile"]').length > ${before}`,
      WAIT_MS,
      'a new History card for the upload mask run',
    )

    const record = await waitForTerminalRecord(server, prompt)

    await verify({ driver, record, server })
  } finally {
    const page = await readImagePage(server)

    for (const record of page.items ?? []) {
      if ((record.input?.prompt ?? '').includes(prompt)) {
        await deleteRecord(server, record.id).catch(() => null)
      }
    }

    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function uploadMaskRunCase(context) {
  return runUploadMaskCase(context, 'upload mask run card', async (params) => {
    const { record, server } = params

    if (record.status !== 'completed') {
      throw new Error(`The upload mask run status is ${String(record.status)}`)
    }

    const output = (record.outputs ?? []).find((entry) => {
      return entry.status === 'saved'
    })

    if (output === undefined) {
      throw new Error('The upload mask run saved no output')
    }

    if (record.maskComposite === undefined) {
      throw new Error('The upload mask run has no composite report')
    }

    const saved = await readRawImage(path.join(server.storageRoot, 'images', output.file))
    const source = await readRawImage(UPLOAD_SOURCE)

    if (saved.info.width !== source.info.width || saved.info.height !== source.info.height) {
      throw new Error('The saved mask output changed size')
    }

    const samples = [
      [0, 0],
      [saved.info.width - 1, 0],
      [0, saved.info.height - 1],
      [saved.info.width - 1, saved.info.height - 1],
    ]

    for (const [x, y] of samples) {
      const offset = (y * saved.info.width + x) * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const diff = Math.abs(saved.data[offset + channel] - source.data[offset + channel])

        if (diff > 2) {
          throw new Error(`The saved mask output is raw at ${x},${y}: diff ${String(diff)}`)
        }
      }
    }

    const corner = 0
    const modelDiff =
      Math.abs(saved.data[corner] - UPLOAD_MODEL.data[corner]) +
      Math.abs(saved.data[corner + 1] - UPLOAD_MODEL.data[corner + 1]) +
      Math.abs(saved.data[corner + 2] - UPLOAD_MODEL.data[corner + 2])

    if (modelDiff < 24) {
      throw new Error('The saved upload mask output matches the raw model fixture')
    }
  })
}

async function uploadAlignmentFailureCase(context) {
  return runUploadMaskCase(context, 'upload mask alignment fail', async (params) => {
    const { driver, record } = params

    if (record.status !== 'failed') {
      throw new Error(`The failed upload mask run status is ${String(record.status)}`)
    }

    const [output] = record.outputs ?? []

    if (output?.status !== 'failed' || !String(output.error ?? '').includes('framing')) {
      throw new Error(`The failed upload mask output is ${JSON.stringify(output)}`)
    }

    await waitForSourceStatus(driver, record.id, 'Failed')

    const isReady = await driver.evaluate(`document.body.innerText.includes('Mask edit ready')`)

    if (isReady) {
      throw new Error('The alignment failure announced Mask edit ready')
    }
  })
}

async function openRecordCase(context) {
  const { driver, server } = context
  const first = await seedImageWithVersion(server, 'e2e previous viewer A')
  const second = await seedImageWithVersion(server, 'e2e previous viewer B [slow]')

  await addSeedVersion(server, first)
  await addSeedVersion(server, second)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await openSourceTile(driver, first.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[data-edit-version="${first.versionId}"]`)})`,
      WAIT_MS,
      'the first record version row',
    )

    await driver.pressKey('Escape')
    await driver.waitFor(`!window.__e2e.exists('[data-edit-strip]')`, WAIT_MS, 'the closed viewer')

    await openMaskOnGeneration(context, 'e2e previous viewer B [slow]')
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'keep it natural')
    await clickGenerate(driver)

    await waitForSourceStatus(driver, second.id, 'Generating')

    const run = await waitForMaskRun(server, second.id, new Set())

    await openSourceTile(driver, second.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[data-edit-run="${run.id}"]`)})`,
      WAIT_MS,
      'the running row on the clicked record',
    )

    await driver.waitFor(
      `(() => {
        const prompt = document.querySelector('[role="dialog"] [data-details-prompt]')
        return (prompt?.textContent ?? '').includes('e2e previous viewer B [slow]')
      })()`,
      WAIT_MS,
      'the clicked record prompt in the viewer',
    )

    const showsFirst = await driver.evaluate(
      `window.__e2e.exists(${JSON.stringify(`[data-edit-version="${first.versionId}"]`)})`,
    )

    if (showsFirst) {
      throw new Error('Clicking the running card opened the previous viewer')
    }

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`[data-edit-version="${second.versionId}"]`)})`,
      WAIT_MS,
      'the clicked record version row',
    )

    await clickRunControl(driver, run.id, 'Cancel')
    await driver.pressKey('Escape')
  } finally {
    await deleteRecord(server, first.id).catch(() => null)
    await deleteRecord(server, second.id).catch(() => null)
  }
}

async function reloadStaleCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e mask reload')

  try {
    await openMaskOnGeneration(context, '[slow] mask reload')
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    await waitForMaskRun(server, record.id, new Set())
    await waitForSourceStatus(driver, record.id, 'Generating')

    await driver.reload()
    await driver.waitFor(
      `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
      WAIT_MS,
      'the app after reload',
    )
    await gotoTab(driver, 'Image')
    await waitForSourceStatus(driver, record.id, 'Generating')

    // The session watch is gone after the reload, so the feed poll alone has to
    // drop the finished attached run from the card.
    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        return tile?.querySelector('[data-status-label]') === null
      })()`,
      WAIT_MS,
      'the source card to clear after the run finishes',
    )
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function waitForLeavingGrace(server, runId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const run = await server.api(`/api/images/${runId}`)

    if (run.submit?.stage !== 'grace') {
      return run
    }

    await sleep(200)
  }

  throw new Error(`The mask run ${runId} never left grace`)
}

async function graceCancelStatus(server, runId) {
  const response = await fetch(`${server.baseUrl}/api/images/${runId}/cancel`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
  })

  return response.status
}

/**
 * A paid mask run keeps Cancel only in grace. Once sent, neither the source
 * card, the versions row nor the server offer a cancel.
 */
async function cancelWindowCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e cancel window source')
  const knownRuns = new Set()

  try {
    await openMaskOnGeneration(context, '[slow] cancel window')
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    const firstRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(firstRun.id)
    await waitForSourceStatus(driver, record.id, 'Generating')

    const cancelled = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
      const button = tile?.querySelector('[data-grace-cancel]')
      if (button === null || button === undefined) return false
      button.click()
      return true
    })()`)

    if (!cancelled) {
      throw new Error('The source card had no grace cancel')
    }

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        return tile?.querySelector('[data-mask-run="running"]') === null
      })()`,
      WAIT_MS,
      'the cancelled mask run to leave the source card',
    )

    if ((await graceCancelStatus(server, firstRun.id)) !== 404) {
      throw new Error('The cancelled mask run still answers cancel')
    }

    // A second run leaves grace. No cancel may remain anywhere.
    await clickGenerate(driver)
    const secondRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(secondRun.id)
    await waitForLeavingGrace(server, secondRun.id)

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(record.id))})
        return tile?.querySelector('[data-grace-cancel]') === null
      })()`,
      WAIT_MS,
      'no grace cancel on the source card after send',
    )

    await openSourceTile(driver, record.id)

    const noRunCancel = await driver.evaluate(`(() => {
      const row = document.querySelector(${JSON.stringify(`[data-edit-run="${secondRun.id}"]`)})
      if (row === null || row === undefined) return true
      return [...row.querySelectorAll('button')].every((node) => {
        return !(node.getAttribute('aria-label') ?? '').startsWith('Cancel')
      })
    })()`)

    if (!noRunCancel) {
      throw new Error('The versions row still offers Cancel after send')
    }

    if ((await graceCancelStatus(server, secondRun.id)) !== 409) {
      throw new Error('The server accepted a cancel after send')
    }
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

function jobRowSelector(runId) {
  return `[data-job-row="image:${runId}"]`
}

async function waitForJobsCount(driver, count) {
  await driver.waitFor(
    `(() => {
      const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
      if (trigger === undefined || trigger === null) return false
      const label = trigger.getAttribute('aria-label') ?? ''
      return Number(label.split(' ')[0]) === ${String(count)}
    })()`,
    WAIT_MS,
    `the jobs badge reading ${String(count)}`,
  )
}

async function openJobsPopover(driver) {
  const clicked = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined || trigger === null) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No visible jobs trigger')
  }

  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
}

async function closeJobsPopover(driver) {
  const isOpen = await driver.evaluate(`window.__e2e.exists('[data-jobs-popover]')`)

  if (!isOpen) {
    return
  }

  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-jobs-popover]')`,
    WAIT_MS,
    'the closed jobs popover',
  )
}

async function readJobRow(driver, runId) {
  return driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(jobRowSelector(runId))})
    if (row === null || row === undefined) return null
    const img = row.querySelector('img')
    const title = row.querySelector('.text-xs.truncate')
    const status = row.querySelector('.text-xxs.truncate')
    return {
      title: title?.innerText.trim() ?? '',
      status: status?.innerText.trim() ?? '',
      thumbSrc: img?.getAttribute('src') ?? '',
      hasProgress: row.querySelector('span.tabular-nums') !== null,
      hasCancel: row.querySelector('button[aria-label^="Cancel "]') !== null,
      hasRetry: row.querySelector('button[aria-label^="Run again "]') !== null,
    }
  })()`)
}

async function waitForJobRow(driver, runId) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(jobRowSelector(runId))})`,
    WAIT_MS,
    `the job row ${runId}`,
  )
}

function assertMaskJobRow(row, params) {
  const { run, title, sourceId } = params

  if (row === null) {
    throw new Error(`The mask job ${run.id} has no row`)
  }

  if (row.title !== title) {
    throw new Error(`The mask job title is ${JSON.stringify(row.title)}`)
  }

  const expectedThumb = `/api/thumbs/edits/${sourceId}/${run.attachedTo.versionId}`

  if (!row.thumbSrc.includes(expectedThumb)) {
    throw new Error(`The mask job thumb is ${JSON.stringify(row.thumbSrc)}`)
  }

  if (!row.hasProgress) {
    throw new Error('The running mask job has no progress mark')
  }
}

async function jobsMaskRunCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e mask jobs source')
  const knownRuns = new Set()
  const title = 'Mask edit · SDXL Image (local)'

  try {
    await openMaskOnGeneration(context, '[slow] mask jobs')
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    const firstRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(firstRun.id)
    await waitForSourceStatus(driver, record.id, 'Generating')
    await waitForJobsCount(driver, 1)
    await openJobsPopover(driver)
    await waitForJobRow(driver, firstRun.id)

    const firstRow = await readJobRow(driver, firstRun.id)

    assertMaskJobRow(firstRow, { run: firstRun, title, sourceId: record.id })

    if (!firstRow.status.startsWith('Processing')) {
      throw new Error(`The mask job status is ${JSON.stringify(firstRow.status)}`)
    }

    if (!firstRow.hasCancel) {
      throw new Error('The mask job row has no cancel during grace')
    }

    const cancelled = await driver.evaluate(`(() => {
      const row = document.querySelector(${JSON.stringify(jobRowSelector(firstRun.id))})
      const button = row?.querySelector('button[aria-label^="Cancel "]')
      if (button === null || button === undefined) return false
      button.click()
      return true
    })()`)

    if (!cancelled) {
      throw new Error('The mask job row cancel was not clickable')
    }

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(jobRowSelector(firstRun.id))})`,
      WAIT_MS,
      'the cancelled mask job row',
    )
    await waitForJobsCount(driver, 0)
    await closeJobsPopover(driver)

    await clickGenerate(driver)
    const secondRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(secondRun.id)
    await waitForSourceStatus(driver, record.id, 'Generating')
    await waitForJobsCount(driver, 1)
    await openJobsPopover(driver)
    await waitForJobRow(driver, secondRun.id)

    const secondRow = await readJobRow(driver, secondRun.id)

    assertMaskJobRow(secondRow, { run: secondRun, title, sourceId: record.id })

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: `mask-run-jobs-${String(context.width)}`,
    })

    const opened = await driver.evaluate(`(() => {
      const row = document.querySelector(${JSON.stringify(jobRowSelector(secondRun.id))})
      const button = row?.querySelector('[data-job-open]')
      if (button === null || button === undefined) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('The mask job row did not open')
    }

    await driver.waitFor(
      `document.querySelector('[data-edit-strip]') !== null`,
      WAIT_MS,
      'the source viewer',
    )
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(`[data-edit-version="${secondRun.attachedTo.versionId}"][data-edit-current="true"]`)}) !== null`,
      WAIT_MS,
      'the source version selected in the viewer',
    )

    await driver.pressKey('Escape')
    await driver.waitFor(`!window.__e2e.exists('[data-edit-strip]')`, WAIT_MS, 'the closed viewer')
    await waitForJobsCount(driver, 0)

    if (await driver.evaluate(`window.__e2e.exists('[data-jobs-popover]')`)) {
      await closeJobsPopover(driver)
    }

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(jobRowSelector(secondRun.id))})`,
      WAIT_MS,
      'the finished mask job row',
    )

    await replacePrompt(driver, 'Area 1 (subject): [fail] mask jobs')
    await driver.waitForIdle()
    await clickGenerate(driver)

    const failedRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(failedRun.id)
    await waitForSourceStatus(driver, record.id, 'Failed')
    await waitForJobsCount(driver, 1)
    await openJobsPopover(driver)
    await waitForJobRow(driver, failedRun.id)

    const failedRow = await readJobRow(driver, failedRun.id)

    if (failedRow === null || failedRow.title !== title) {
      throw new Error(`The failed mask job row is ${JSON.stringify(failedRow)}`)
    }

    if (!failedRow.status.startsWith('Failed')) {
      throw new Error(`The failed mask job status is ${JSON.stringify(failedRow.status)}`)
    }

    if (!failedRow.hasRetry) {
      throw new Error('The failed mask job row has no retry')
    }

    const retried = await driver.evaluate(`(() => {
      const row = document.querySelector(${JSON.stringify(jobRowSelector(failedRun.id))})
      const button = row?.querySelector('button[aria-label^="Run again "]')
      if (button === null || button === undefined) return false
      button.click()
      return true
    })()`)

    if (!retried) {
      throw new Error('The failed mask job retry was not clickable')
    }

    const retryRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(retryRun.id)
    await waitForJobRow(driver, retryRun.id)

    const retryRow = await readJobRow(driver, retryRun.id)

    assertMaskJobRow(retryRow, { run: retryRun, title, sourceId: record.id })
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/server/repos/images.ts',
  'src/lib/feed/output-items.ts',
  'src/features/history/list/*',
  'src/features/history/status/*',
  'src/features/studio/JobWatcher.tsx',
  'src/features/workspace/image-feed-items.ts',
  'src/features/image-generator/mask-runs.ts',
  'src/features/image-generator/retry-mask-run.ts',
  'src/features/image-generator/use-mask-run-watch.ts',
]

export const maskRunCardCases = [
  {
    name: 'mask/run-card',
    run: maskRunCardCase,
    // The queued submit must outlast the DPR2 capture so Cancel is still there.
    // The framing guard needs texture in the unchanged ring, which a solid mock PNG lacks.
    serverEnv: {
      OPENROUTER_MOCK: '1',
      E2E_SUBMIT_GRACE_MS: '5000',
      E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE,
    },
  },
  {
    name: 'mask/run-card-upload',
    run: uploadMaskRunCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: UPLOAD_MODEL.file },
  },
  {
    name: 'mask/run-card-upload-alignment',
    run: uploadAlignmentFailureCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
  {
    name: 'mask/run-card-open-record',
    run: openRecordCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
  {
    name: 'mask/run-card-reload',
    run: reloadStaleCase,
    // The run must still be active after a slow throttle-8 reload.
    serverEnv: {
      OPENROUTER_MOCK: '1',
      E2E_SUBMIT_GRACE_MS: '8000',
      E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE,
    },
  },
  {
    name: 'mask/run-card-cancel-window',
    run: cancelWindowCase,
    // The grace window must outlast the first cancel click and the row checks.
    serverEnv: {
      OPENROUTER_MOCK: '1',
      E2E_SUBMIT_GRACE_MS: '8000',
      E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE,
    },
  },
  {
    name: 'mask/run-card-jobs',
    run: jobsMaskRunCase,
    serverEnv: {
      OPENROUTER_MOCK: '1',
      E2E_SUBMIT_GRACE_MS: '8000',
      E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE,
    },
  },
]
