import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import { clearDpr, gotoTab, openApp, setDpr, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 30_000
const HISTORY_LABEL = 'div:has(> [data-landmark="history-toolbar"]) > span'

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
}

function rowOf(recordId) {
  return `[data-demo-record="${recordId}"]`
}

/**
 * Writes one edit version so the details panel has a real version row.
 */
async function seedVersionRow(server, record) {
  const output = record.output

  if (output === undefined) {
    throw new Error('The seeded video has no saved output')
  }

  const dir = path.join(server.storageRoot, 'edits', record.id)
  const coverId = randomUUID()
  const file = `${coverId}.mp4`
  const width = output.width ?? 1280
  const height = output.height ?? 720

  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(path.join(server.storageRoot, 'videos', output.video), path.join(dir, file))

  const versions = [
    {
      id: 'cursor-original',
      parentId: null,
      toolId: 'upscale',
      file: `videos/${output.video}`,
      width,
      height,
      hasAlpha: false,
      ...(output.durationSec === undefined ? {} : { durationSec: output.durationSec }),
      label: 'Original',
      createdAt: '2026-01-01T00:00:00.000Z',
      status: 'completed',
    },
    {
      id: coverId,
      parentId: 'cursor-original',
      toolId: 'upscale',
      file: `edits/${record.id}/${file}`,
      width,
      height,
      hasAlpha: false,
      ...(output.durationSec === undefined ? {} : { durationSec: output.durationSec }),
      label: 'Upscale 2x',
      createdAt: '2026-01-01T00:00:01.000Z',
      status: 'completed',
    },
  ]

  await fs.writeFile(
    path.join(dir, 'stack.json'),
    JSON.stringify({ recordId: record.id, coverId, versions }),
  )
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId }),
  })
}

async function cursorAt(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No element to point at: ${selector}`)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: rect.x + Math.min(rect.width / 2, 16),
    y: rect.y + rect.height / 2,
  })

  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    return node === null ? null : getComputedStyle(node).cursor
  })()`)
}

async function assertCursor(driver, selector, expected, label) {
  const cursor = await cursorAt(driver, selector)

  if (cursor !== expected) {
    throw new Error(`The ${label} cursor is ${JSON.stringify(cursor)}, expected ${expected}`)
  }

  console.log(`# cursor ${label} ${cursor}`)
}

async function cursorDefaults(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e cursor ${String(Date.now())}`, { resolution: '480p' })

  await seedVersionRow(server, record)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'List')

  const row = rowOf(record.id)

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`${row} [data-edit-strip] li[data-edit-version]`)})`,
    WAIT_MS,
    'the seeded version row',
  )

  await assertCursor(
    driver,
    `${row} [data-details-panel] > div:first-child > span`,
    'default',
    'card title',
  )
  await assertCursor(
    driver,
    `${row} [data-edit-strip] li[data-edit-version]`,
    'default',
    'version row',
  )
  await assertCursor(driver, HISTORY_LABEL, 'default', 'toolbar label')
  await assertCursor(driver, `${row} [data-details-prompt]`, 'text', 'details prompt')

  await setDpr(driver, 2)
  await shoot(driver, 'cursor-dpr2')
  await clearDpr(driver)

  console.log(
    'cursor: non-selectable text is the default arrow, the details prompt is the text cursor',
  )
}

export const globs = [
  'src/app/globals.css',
  'src/features/history/details/**',
  'src/features/history/list/**',
  'src/ui/form/**',
]

export const cursorCases = [
  {
    name: 'selection/cursors',
    run: cursorDefaults,
    needsSeed: false,
    fresh: true,
  },
]
