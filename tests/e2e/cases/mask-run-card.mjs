import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { clickGenerate, confirmDialog, fillMaskAreaText, replacePrompt } from '../lib/dom.mjs'
import { readImagePage, seedImage } from '../lib/server.mjs'

import { deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const CARD_WAIT_MS = 5_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'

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

async function visibleCardCount(server) {
  const page = await readImagePage(server)

  return (page.items ?? []).length
}

async function newMaskRun(server, sourceId, known) {
  // A fast failing run may leave the active list before the first poll.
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

async function readStack(server, recordId) {
  return server.api(`/api/edits/${recordId}`)
}

async function maskVersionsOf(server, recordId) {
  const stack = await readStack(server, recordId)

  return (stack.versions ?? []).filter((version) => {
    return version.label === 'Mask edit' && version.hidden !== true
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

  return record
}

async function paintStroke(driver) {
  await driver.clickText('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null || rect.width < 50 || rect.height < 50) {
    throw new Error(`The mask canvas rect is ${JSON.stringify(rect)}`)
  }

  const before = await driver.evaluate(
    `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`,
  )

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.2

  await driver.send('Page.bringToFront')
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 20; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 20,
      y: startY,
      button: 'left',
      buttons: 1,
    })
    await sleep(20)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await driver.waitFor(
    `(() => {
      const value = document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''
      return value !== 'empty' && value !== ${JSON.stringify(before)}
    })()`,
    WAIT_MS,
    'the committed mask stroke',
  )
}

async function applyMask(driver) {
  await driver.clickText('Apply')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor to close after Apply',
  )
  await driver.waitForIdle()
}

function tileSelector(id) {
  return `[data-demo-record="${id}"]`
}

async function maskRunCardCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e mask run card')
  const knownRuns = new Set()

  try {
    await openMaskOnGeneration(context, '[slow] mask run card')
    await paintStroke(driver)
    await applyMask(driver)

    const cardsBefore = await visibleCardCount(server)

    // The painted area has no reference, so it needs a description first.
    await fillMaskAreaText(driver, 'make it natural')

    await clickGenerate(driver)

    const firstRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(firstRun.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileSelector(firstRun.id))})`,
      CARD_WAIT_MS,
      'the pending mask card',
    )

    const firstTile = await driver.evaluate(`(() => {
      const tiles = [...document.querySelectorAll('[data-landmark="history-tile"]')]
      const tile = document.querySelector(${JSON.stringify(tileSelector(firstRun.id))})
      return {
        isFirst: tiles[0]?.dataset.demoRecord === ${JSON.stringify(firstRun.id)},
        hasStatus: tile?.querySelector('[data-status-label]')?.innerText.trim() !== '',
        hasCancel: tile?.querySelector('[data-grace-cancel]') !== null,
      }
    })()`)

    if (!firstTile.isFirst || !firstTile.hasStatus || !firstTile.hasCancel) {
      throw new Error(`The pending mask card is ${JSON.stringify(firstTile)}`)
    }

    if ((await visibleCardCount(server)) !== cardsBefore + 1) {
      throw new Error('The running mask run is not listed as one History card')
    }

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(firstRun.id))})
        const label = tile?.querySelector('[data-status-label]')
        return label !== undefined && label !== null && label.textContent.trim() === 'Processing'
      })()`,
      CARD_WAIT_MS,
      'the pending mask card to show Processing',
    )

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-run-card-pending-1440',
    })

    const cancelled = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector(firstRun.id))})
      const button = tile?.querySelector('[data-grace-cancel]')
      if (button === null || button === undefined) return false
      button.click()
      return true
    })()`)

    if (!cancelled) {
      throw new Error('The pending mask card has no cancel')
    }

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(tileSelector(firstRun.id))})`,
      WAIT_MS,
      'the cancelled mask card to leave History',
    )

    await clickGenerate(driver)
    const secondRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(secondRun.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileSelector(secondRun.id))})`,
      CARD_WAIT_MS,
      'the second pending mask card',
    )

    const knownVersions = new Set(
      (await maskVersionsOf(server, record.id)).map((version) => {
        return version.id
      }),
    )

    const version = await waitForNewMaskVersion(server, record.id, knownVersions)

    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(tileSelector(secondRun.id))})`,
      WAIT_MS,
      'the finished mask card to leave History',
    )

    await driver.waitFor(
      `document.body.innerText.includes('Mask edit ready')`,
      WAIT_MS,
      'the mask ready toast',
    )

    const stack = await readStack(server, record.id)

    if (stack.coverId !== version.id) {
      throw new Error(`The source cover is ${stack.coverId}, wanted ${version.id}`)
    }

    if (
      stack.versions.some((entry) => {
        return entry.hidden === true
      })
    ) {
      throw new Error('The mask run wrote a hidden full model output')
    }

    if ((await visibleCardCount(server)) !== cardsBefore) {
      throw new Error('The finished mask run left a History card')
    }

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileSelector(record.id))})`,
      WAIT_MS,
      'the source card after the mask',
    )

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: 'mask-run-card-done-1440',
    })

    // A second run with [fail] must leave a failed card and no version row.
    await replacePrompt(driver, 'Area 1 (subject): [fail] mask run card')
    await driver.waitForIdle()

    const versionsBeforeFail = (await maskVersionsOf(server, record.id)).length
    const cardsBeforeFail = await visibleCardCount(server)
    await clickGenerate(driver)

    const failedRun = await waitForMaskRun(server, record.id, knownRuns)
    knownRuns.add(failedRun.id)

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileSelector(failedRun.id))})`,
      CARD_WAIT_MS,
      'the failing mask card',
    )

    const failedDeadline = Date.now() + WAIT_MS

    while (Date.now() < failedDeadline) {
      const current = await server.api(`/api/images/${failedRun.id}`)

      if (current.status === 'failed') {
        break
      }

      await sleep(250)
    }

    await driver.waitFor(
      `(() => {
        const tile = document.querySelector(${JSON.stringify(tileSelector(failedRun.id))})
        const label = tile?.querySelector('[data-status-label]')
        return label !== undefined && label !== null && label.textContent.trim() === 'Failed'
      })()`,
      WAIT_MS,
      'the failed mask card',
    )

    if ((await maskVersionsOf(server, record.id)).length !== versionsBeforeFail) {
      throw new Error('The failed mask run wrote a version row')
    }

    if ((await visibleCardCount(server)) !== cardsBeforeFail + 1) {
      throw new Error('The failed mask run has no History card')
    }

    await driver.hover(tileSelector(failedRun.id))
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${tileSelector(failedRun.id)} [aria-label="Regenerate"]`)})`,
      10_000,
      'the failed mask card Regenerate action',
    )

    const dismissed = await driver.evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(`${tileSelector(failedRun.id)} [aria-label="Delete"]`)})
      if (button === null) return false
      button.click()
      return true
    })()`)

    if (!dismissed) {
      throw new Error('The failed mask card has no Delete action')
    }

    await confirmDialog(driver, 'Delete image?', 'Delete')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(tileSelector(failedRun.id))})`,
      WAIT_MS,
      'the dismissed failed mask card',
    )
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440]

export const globs = [
  'src/server/repos/images.ts',
  'src/lib/feed/output-items.ts',
  'src/features/history/list/*',
  'src/features/image-generator/mask-runs.ts',
  'src/features/image-generator/use-mask-run-watch.ts',
]

export const maskRunCardCases = [
  {
    name: 'mask/run-card',
    run: maskRunCardCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
