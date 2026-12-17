import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000

const OUTCOMES = [
  { name: 'output', status: 'completed' },
  { name: 'no-faces', status: 'completed', outcome: 'no-faces', hasRow: true },
  { name: 'failed', status: 'failed', error: 'Upscale failed' },
  { name: 'cancelled', status: 'cancelled', reason: 'app-closed', hasRow: true },
]

function tileOf(recordId) {
  return `#history-item-${recordId}`
}

async function seedToolRun(server, record, outcome) {
  const toolId = randomUUID()
  const dir = path.join(server.storageRoot, 'tools')
  const now = new Date().toISOString()

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(
    path.join(dir, `${toolId}.json`),
    JSON.stringify({
      id: toolId,
      createdAt: now,
      updatedAt: now,
      role: 'upscale_video',
      engine: 'builtin',
      source: { recordKind: 'video', recordId: record.id },
      fromVersionId: null,
      inputs: { scale: 2 },
      status: outcome.status,
      outcome: outcome.outcome,
      error: outcome.error,
      reason: outcome.reason,
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
      outputs: [],
    }),
  )

  return toolId
}

function exists(selector) {
  return `window.__e2e.exists(${JSON.stringify(selector)})`
}

async function assertFinishedDisplay(context, seeded) {
  const { driver } = context
  const row = tileOf(seeded.recordId)
  const viewerRun = `[role="dialog"] [data-edit-run="${seeded.toolId}"]`

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(exists(row), WAIT_MS, 'the seeded video card')

  if (await driver.evaluate(exists(`${row} [data-run-badge]`))) {
    throw new Error(`A finished ${seeded.name} run keeps the card badge`)
  }

  if (await driver.evaluate(exists(`${row} [data-pending-effect]`))) {
    throw new Error(`A finished ${seeded.name} run keeps the card ring`)
  }

  if (!(await driver.evaluate(exists(`${row} img, ${row} video`)))) {
    throw new Error(`The card media is hidden after a ${seeded.name} run`)
  }

  await tileClick(driver, 'Open video details')
  await driver.waitFor(exists('[role="dialog"]'), WAIT_MS, 'the details dialog')

  // Only an adopted no-faces or stopped run keeps a run row after a restart.
  // A completed success and a failed run are not adopted, so they have no row to select.
  if (seeded.hasRow) {
    await driver.waitFor(exists(viewerRun), WAIT_MS, `the ${seeded.name} run row`)
  }

  if (await driver.evaluate(exists(viewerRun))) {
    await driver.mouseClick(`${viewerRun} [data-run-open]`)
    await driver.waitFor(
      exists('[role="dialog"] [data-edit-run][data-edit-run-current="true"]'),
      WAIT_MS,
      'the finished run row selected',
    )
  }

  if (await driver.evaluate(exists('[role="dialog"] [data-run-badge]'))) {
    throw new Error(`The viewer shows a badge after a ${seeded.name} run`)
  }

  if (await driver.evaluate(exists('[role="dialog"] [data-pending-effect]'))) {
    throw new Error(`The viewer shows a ring after a ${seeded.name} run`)
  }

  if (!(await driver.evaluate(exists('[role="dialog"] img, [role="dialog"] video')))) {
    throw new Error(`The viewer media is hidden after a ${seeded.name} run`)
  }

  await driver.pressKey('Escape')
  await setView(driver, 'List')
  await driver.waitFor(exists(row), WAIT_MS, 'the seeded video row')

  if (await driver.evaluate(exists(`${row} [data-run-badge]`))) {
    throw new Error(`A finished ${seeded.name} run keeps the list row badge`)
  }

  if (await driver.evaluate(exists(`${row} [data-pending-effect]`))) {
    throw new Error(`A finished ${seeded.name} run keeps the list row ring`)
  }

  if (!(await driver.evaluate(exists(`${row} img, ${row} video`)))) {
    throw new Error(`The list row media is hidden after a ${seeded.name} run`)
  }

  console.log(`run-outcomes ${seeded.name}: no ring or badge, media visible`)
}

async function runOutcome(context, outcome) {
  const { server } = context
  const record = await seedVideo(server, `e2e run outcome ${outcome.name} ${String(Date.now())}`, {
    resolution: '480p',
  })
  const toolId = await seedToolRun(server, record, outcome)

  try {
    await assertFinishedDisplay(context, {
      name: outcome.name,
      recordId: record.id,
      toolId,
      hasRow: outcome.hasRow,
    })
  } finally {
    await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

function outputCase(context) {
  return runOutcome(context, OUTCOMES[0])
}

function noFacesCase(context) {
  return runOutcome(context, OUTCOMES[1])
}

function failedCase(context) {
  return runOutcome(context, OUTCOMES[2])
}

function cancelledCase(context) {
  return runOutcome(context, OUTCOMES[3])
}

export const widths = [1440]

export const globs = [
  'src/features/history/list/**',
  'src/features/tools/tool-run-status.ts',
  'src/core/tools/tool-types.ts',
]

export const runOutcomeCases = [
  { name: 'run-outcomes/output', run: outputCase, needsSeed: false, fresh: true },
  { name: 'run-outcomes/no-faces', run: noFacesCase, needsSeed: false, fresh: true },
  { name: 'run-outcomes/failed', run: failedCase, needsSeed: false, fresh: true },
  { name: 'run-outcomes/cancelled', run: cancelledCase, needsSeed: false, fresh: true },
]
