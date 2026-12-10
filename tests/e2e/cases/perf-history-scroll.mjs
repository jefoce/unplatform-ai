import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { recordFrameSample } from '../lib/perf-metrics.mjs'
import {
  frameFailure,
  formatFrameReport,
  measureVsync,
  startFrameSampler,
  startTrace,
  stopFrameSampler,
  stopTrace,
  summarizeMainThread,
} from '../lib/perf-vsync.mjs'
import { seedImage } from '../lib/server.mjs'

const RECORD_COUNT = 500
const TOOL_COUNT = 100
const WAIT_MS = 60_000
const SCROLL_STEPS = 40

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Test-only busy work per scroll tick, to prove the frame check fails a regression.
 */
function busyMs() {
  const raw = process.env.E2E_PERF_BUSY_MS

  if (raw === undefined) {
    return 0
  }

  const value = Number(raw)

  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * Clones one seeded record so the feed holds many valid records without many jobs.
 */
async function cloneImages(server, template) {
  const dir = path.join(server.storageRoot, 'images')
  const base = JSON.parse(await fs.readFile(path.join(dir, `${template.id}.json`), 'utf8'))

  for (let index = 0; index < RECORD_COUNT; index += 1) {
    const id = randomUUID()
    const clone = {
      ...base,
      id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    clone.outputs = (base.outputs ?? []).map((output) => {
      return { ...output, id: randomUUID() }
    })

    await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(clone))
  }
}

/**
 * Writes tool rows on the first record so the edit strip is heavy while scrolling.
 */
async function seedToolRuns(server, recordId) {
  const dir = path.join(server.storageRoot, 'tools')
  const now = new Date().toISOString()

  await fs.mkdir(dir, { recursive: true })

  for (let index = 0; index < TOOL_COUNT; index += 1) {
    const id = randomUUID()

    await fs.writeFile(
      path.join(dir, `${id}.json`),
      JSON.stringify({
        id,
        createdAt: now,
        updatedAt: now,
        role: 'upscale',
        engine: 'builtin',
        source: { recordKind: 'image', recordId, outputId: null },
        fromVersionId: null,
        inputs: { scale: 2 },
        status: 'completed',
        cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
        outputs: [],
      }),
    )
  }
}

function attachFeedScript() {
  return `(() => {
    const feed = [...document.querySelectorAll('[id^="history-item-"]')]
      .map((tile) => {
        let node = tile.parentElement
        while (node !== null && node !== document.body) {
          const style = getComputedStyle(node)
          if (style.overflowY === 'auto' && node.scrollHeight > node.clientHeight) {
            return node
          }
          node = node.parentElement
        }
        return null
      })
      .find((node) => node !== null)
    if (feed === undefined) {
      return false
    }
    window.__scrollFeed = feed
    return true
  })()`
}

async function historyScrollCase(context) {
  const { driver, server } = context
  const template = await seedImage(server, `e2e scroll ${String(Date.now())}`)

  await cloneImages(server, template)
  await seedToolRuns(server, template.id)
  // The index caches the directory mtime, which coarse filesystems update once a second.
  await server.restart()

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    // The grid virtualizes rows, so assert a scrollable feed, not a DOM tile count.
    await driver.waitFor(
      `[...document.querySelectorAll('[id^="history-item-"]')].some((tile) => {
        let node = tile.parentElement
        while (node !== null && node !== document.body) {
          const style = getComputedStyle(node)
          if (style.overflowY === 'auto' && node.scrollHeight > node.clientHeight) {
            return true
          }
          node = node.parentElement
        }
        return false
      })`,
      WAIT_MS,
      'the large history feed',
    )

    const started = await driver.evaluate(attachFeedScript())

    if (!started) {
      throw new Error('No scrollable history feed found')
    }

    const vsync = await measureVsync(driver)
    const trace = await startTrace(driver)
    await startFrameSampler(driver)
    const span = await driver.evaluate('Math.max(window.__scrollFeed.clientHeight, 1)')
    const busy = busyMs()

    for (let step = 0; step < SCROLL_STEPS; step += 1) {
      await driver.evaluate(`(() => {
        window.__scrollFeed.scrollTop += ${String(span)}
        dispatchEvent(new Event('scroll'))
        const busyUntil = performance.now() + ${String(busy)}
        while (performance.now() < busyUntil) {}
      })()`)
      await sleep(16)
    }

    await driver.waitForIdle()

    const sample = await stopFrameSampler(driver)
    const traced = await stopTrace(driver, trace)

    if (sample === null) {
      throw new Error('The scroll sampler recorded no frames')
    }

    const mainThread = summarizeMainThread(traced.events, sample.frames, traced.anchor)
    const frameParams = { frames: sample.frames, vsync, longTasks: sample.longTasks, mainThread }
    const failure = frameFailure(frameParams)

    recordFrameSample({
      name: 'perf/history-scroll',
      sample: '1440',
      frameParams,
      mainThread,
      isPass: failure === null,
    })

    console.log(`# ${formatFrameReport('history scroll', frameParams)}`)

    if (failure !== null) {
      throw new Error(failure)
    }
  } finally {
    await server.api(`/api/images/${template.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**', 'src/features/studio/**']

export const historyScrollCases = [
  {
    name: 'perf/history-scroll',
    run: historyScrollCase,
  },
]
