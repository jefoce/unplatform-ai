import { gotoTab, openApp, tileClick } from '../lib/dom.mjs'
import { leakFailures, readLeakSnapshot } from '../lib/leaks.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const POLL_MS = 250
const TOOL_WAIT_MS = 60_000
const VIEWER_CYCLES = 20
const TOOL_RUNS = 10

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function waitTool(server, id) {
  const deadline = Date.now() + TOOL_WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run ${id} ended ${record.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function runTool(server, source) {
  const created = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'remove_background',
      engine: 'builtin',
      source,
      fromVersionId: null,
      inputs: { edge: 'soft' },
      origin: { kind: 'tool', tool: 'remove_background', options: {} },
      destination: 'version',
    }),
  })

  return waitTool(server, created.id)
}

async function openViewer(driver) {
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
}

async function closeViewer(driver) {
  await driver.clickLabel('Close')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')
}

/**
 * Reports heap, DOM, listener and fd growth after viewer cycles and tool runs.
 */
async function run(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e leaks ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').some((node) => node.getAttribute('aria-label') === 'Open image details')`,
    WAIT_MS,
    'the seeded image tile',
  )

  const before = await readLeakSnapshot({ driver, server })

  try {
    for (let index = 0; index < VIEWER_CYCLES; index += 1) {
      await openViewer(driver)
      await closeViewer(driver)
    }

    for (let index = 0; index < TOOL_RUNS; index += 1) {
      await runTool(server, source)
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }

  await sleep(1_000)

  const after = await readLeakSnapshot({ driver, server })
  const failures = leakFailures(before, after)

  console.log('[leaks]', JSON.stringify({ before, after, failures }))

  if (failures.length > 0) {
    throw new Error(`Leak growth past the limit: ${failures.join('; ')}`)
  }
}

export const widths = [1440]

export const globs = [
  'src/features/viewers/**',
  'src/server/jobs/tool-*.ts',
  'src/server/services/leak-counters.ts',
]

export const leakCases = [
  {
    name: 'leaks/session-growth',
    run,
  },
]
