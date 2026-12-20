import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 20_000

async function clickVisibleJobsTrigger(driver) {
  const clicked = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No visible jobs trigger')
  }
}

/**
 * Writes the record the boot reconcile leaves behind when the app quits mid run.
 */
async function seedStoppedRun(server) {
  const record = await seedImage(server, `e2e app closed ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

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
      role: 'upscale',
      engine: 'builtin',
      source: { recordKind: 'image', recordId: record.id, outputId: output.id },
      fromVersionId: null,
      inputs: { scale: 2 },
      status: 'cancelled',
      reason: 'app-closed',
      cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
      outputs: [],
    }),
  )

  return { record, output, toolId }
}

function assertStopped(row) {
  if (row === null) {
    throw new Error('The stopped run row is missing')
  }

  if (!row.text.includes('Stopped when the app closed')) {
    throw new Error(`The stopped row text is ${row.text}`)
  }

  if (!row.hasRunAgain) {
    throw new Error('The stopped row has no Run again action')
  }
}

async function appClosedRun(context) {
  const { driver, server } = context
  const seeded = await seedStoppedRun(server)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${seeded.output.id}')`,
      WAIT_MS,
      'the seeded image tile',
    )

    await clickVisibleJobsTrigger(driver)
    await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
    await driver.waitFor(
      `window.__e2e.exists('[data-job-row="tool:${seeded.toolId}"]')`,
      WAIT_MS,
      'the stopped job row',
    )

    const jobRow = await driver.evaluate(`(() => {
      const row = document.querySelector('[data-job-row="tool:${seeded.toolId}"]')
      if (row === null) return null
      return {
        text: row.innerText,
        hasRunAgain: row.querySelector('[aria-label^="Run again "]') !== null,
      }
    })()`)

    assertStopped(jobRow)

    await clickVisibleJobsTrigger(driver)
    await driver.waitFor(
      `!window.__e2e.exists('[data-jobs-popover]')`,
      WAIT_MS,
      'the jobs popover to close',
    )

    await driver.mouseClick(`#history-item-${seeded.output.id} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the details dialog')
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-run="${seeded.toolId}"]')`,
      WAIT_MS,
      'the stopped run in the version strip',
    )

    const stripRow = await driver.evaluate(`(() => {
      const row = document.querySelector('[role="dialog"] [data-edit-run="${seeded.toolId}"]')
      if (row === null) return null
      return {
        text: row.innerText,
        hasRunAgain: row.querySelector('[aria-label^="Run again "]') !== null,
      }
    })()`)

    assertStopped(stripRow)

    await driver.evaluate(`(() => {
      const button = document.querySelector(
        '[role="dialog"] [aria-label^="Dismiss "]',
      )
      button?.click()
    })()`)
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [data-edit-run="${seeded.toolId}"]')`,
      WAIT_MS,
      'the dismissed run to leave the version strip',
    )

    console.log(`app-closed ${String(context.width)}: stop row, Run again and dismiss passed`)
  } finally {
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**', 'src/features/tools/tool-run*.ts']

export const appClosedCases = [
  {
    name: 'tools/app-closed-run',
    run: appClosedRun,
    needsSeed: false,
    fresh: true,
  },
]
