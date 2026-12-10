import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const RECORD_COUNT = 500
const TOOL_COUNT = 100
const WAIT_MS = 60_000
const FRAME_BUDGET_MS = 16
const SCROLL_STEPS = 40

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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

function samplerScript() {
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
    const perf = { frames: [], running: true, last: performance.now(), handle: 0 }
    const tick = (now) => {
      if (!perf.running) {
        return
      }
      perf.frames.push(now - perf.last)
      perf.last = now
      perf.handle = requestAnimationFrame(tick)
    }
    perf.handle = requestAnimationFrame(tick)
    window.__scrollPerf = perf
    window.__scrollFeed = feed
    return true
  })()`
}

function resultScript() {
  return `(() => {
    const perf = window.__scrollPerf
    if (perf === undefined) {
      return null
    }
    perf.running = false
    cancelAnimationFrame(perf.handle)
    const frames = perf.frames.slice(1).sort((left, right) => left - right)
    const at = (rank) => frames[Math.min(frames.length - 1, Math.floor(frames.length * rank))] ?? 0
    return {
      count: frames.length,
      p50: Number(at(0.5).toFixed(2)),
      p95: Number(at(0.95).toFixed(2)),
      max: Number((frames[frames.length - 1] ?? 0).toFixed(2)),
    }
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

    const started = await driver.evaluate(samplerScript())

    if (!started) {
      throw new Error('No scrollable history feed found')
    }

    const span = await driver.evaluate('Math.max(window.__scrollFeed.clientHeight, 1)')

    for (let step = 0; step < SCROLL_STEPS; step += 1) {
      await driver.evaluate(`(() => {
        window.__scrollFeed.scrollTop += ${String(span)}
        dispatchEvent(new Event('scroll'))
      })()`)
      await sleep(16)
    }

    await driver.waitForIdle()

    const result = await driver.evaluate(resultScript())

    console.log(
      `# history scroll p50 ${String(result.p50)} ms p95 ${String(result.p95)} ms max ${String(result.max)} ms over ${String(result.count)} frames`,
    )

    if (result.p95 > FRAME_BUDGET_MS) {
      throw new Error(
        `History scroll p95 ${String(result.p95)} ms exceeds ${String(FRAME_BUDGET_MS)} ms`,
      )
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
