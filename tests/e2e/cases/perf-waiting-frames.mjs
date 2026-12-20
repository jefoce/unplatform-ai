import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { explainFrameFailure, markStep, saveTrace } from '../lib/perf-attribution.mjs'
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
  withPerfThrottle,
} from '../lib/perf-vsync.mjs'
import { waitRecord } from '../lib/server.mjs'
import { withTraceLock } from '../lib/trace-lock.mjs'

const WAIT_MS = 30_000
const TRACE_MS = 10_000
const BUSY_POLL_MS = 50

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Writes one completed video record and preview directly, so the long mock
 * generate hold only affects the waiting generation.
 */
async function seedCompletedVideo(server, label) {
  const id = randomUUID()
  const videosDir = path.join(server.storageRoot, 'videos')
  const mp4 = path.join(videosDir, `${id}.mp4`)
  const preview = path.join(videosDir, `${id}.preview.webp`)

  await fs.mkdir(videosDir, { recursive: true })
  await fs.copyFile(path.join(process.cwd(), 'tests/fixtures/media/sample.mp4'), mp4)
  await sharp(path.join(process.cwd(), 'tests/fixtures/media/sample.jpg'))
    .resize(640, 360)
    .webp()
    .toFile(preview)

  const stat = await fs.stat(mp4)
  const now = new Date().toISOString()
  const record = {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    input: {
      presetId: 'wan-3.0',
      tab: 'references',
      prompt: `e2e waiting frames source ${label} ${id}`,
      audio: true,
      duration: 5,
      aspectRatio: '16:9',
      resolution: '480p',
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: 'wan-3.0', title: 'Wan 3.0', slug: 'alibaba/wan-3.0' },
    inputsSnapshot: {},
    job: {
      id: `job-${id}`,
      submittedAt: now,
      startedAt: now,
      completedAt: now,
    },
    seedUsed: null,
    favorite: false,
    cost: {
      currency: 'USD',
      pricePerSec: null,
      priceSource: 'mock',
      estimatedUsd: 0,
      actualUsd: 0,
      pricingVersion: 1,
      isByok: false,
      billed: false,
    },
    output: {
      video: `${id}.mp4`,
      preview: `${id}.preview.webp`,
      width: 640,
      height: 360,
      durationSec: 5,
      bytes: stat.size,
    },
  }

  await fs.writeFile(path.join(videosDir, `${id}.json`), JSON.stringify(record))

  return record
}

async function startSmooth(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const opened = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === 'Smooth motion'
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The Tools menu has no Smooth motion item')
  }

  await driver.waitFor(`window.__e2e.exists('[data-smooth-panel]')`, WAIT_MS, 'the Smooth panel')

  const clicked = await driver.evaluate(`(() => {
    const button = document.querySelector('[data-smooth-panel] [data-tool-primary]')
    if (button === null || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Smooth panel has no usable Smooth button')
  }

  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-edit-run][data-edit-run-current="true"]')`,
    WAIT_MS,
    'the selected run row',
  )

  if (await driver.evaluate(`window.__e2e.exists('[data-smooth-panel]')`)) {
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-smooth-panel]')`,
      WAIT_MS,
      'the Smooth panel to close',
    )
  }
}

async function waitTool(server, predicate, label) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const found = tools.find(predicate)

    if (found !== undefined) {
      return found
    }

    await delay(BUSY_POLL_MS)
  }

  throw new Error(`Timed out waiting for the ${label} tool run`)
}

/**
 * The glow gradient must reach transparent before the biggest scale edge.
 */
async function assertContainedGlow(driver) {
  const image = await driver.evaluate(`(() => {
    const glow = document.querySelector('[role="dialog"] .pending-glow')
    if (glow === null) return null
    return getComputedStyle(glow).backgroundImage
  })()`)

  if (image === null) {
    throw new Error('The waiting overlay has no glow')
  }

  const stops = [
    ...image.matchAll(/(?:rgba?\([^)]*\)|color\([^)]*\)|transparent)\s+(\d+(?:\.\d+)?)%/g),
  ].map((match) => {
    return Number(match[1])
  })
  const maxStop = stops.length === 0 ? 100 : Math.max(...stops)

  if (!image.includes('closest-side') || maxStop > 92) {
    throw new Error(`The waiting glow is clipped before its box edge: ${image}`)
  }
}

async function waitingFramesCase(context) {
  const { driver, server, width } = context
  const sourceOne = await seedCompletedVideo(server, 'one')
  const sourceTwo = await seedCompletedVideo(server, 'two')
  const tools = []
  let generation = null

  await server.restart()

  try {
    generation = await server.api('/api/generations', {
      method: 'POST',
      body: JSON.stringify({
        presetId: 'happywan',
        tab: 'references',
        prompt: `e2e waiting frames ${String(Date.now())}`,
        audio: true,
        duration: 5,
        aspectRatio: '16:9',
        resolution: '480p',
        frames: { start: null, end: null },
        references: [],
        seed: null,
      }),
    })
    await waitRecord(
      server,
      '/api/generations',
      generation.id,
      (record) => {
        return record.status === 'in_progress' || record.status === 'pending'
      },
      'waiting HappyWan generation',
    )

    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${sourceOne.id}`)})`,
      WAIT_MS,
      'the first video tile',
    )

    await driver.click(`#history-item-${sourceOne.id} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await startSmooth(driver)
    const first = await waitTool(
      server,
      (tool) => {
        return tool.role === 'smooth_motion' && tool.source?.recordId === sourceOne.id
      },
      'first',
    )
    tools.push(first.id)
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the opened viewer to close',
    )

    await driver.click(`#history-item-${sourceTwo.id} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await startSmooth(driver)
    const queued = await waitTool(
      server,
      (tool) => {
        return tool.role === 'smooth_motion' && tool.source?.recordId === sourceTwo.id
      },
      'queued',
    )
    tools.push(queued.id)
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the opened viewer to close',
    )

    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`#history-item-${generation.id}`)})`,
      WAIT_MS,
      'the waiting HappyWan tile',
    )
    await driver.click(`#history-item-${generation.id} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-pending-effect]')`,
      WAIT_MS,
      'the waiting overlay',
    )
    await driver.waitFor(
      `document.querySelector('[role="dialog"] [data-status-label]')?.innerText.includes('Generating') === true`,
      WAIT_MS,
      'the Generating status label',
    )
    await assertContainedGlow(driver)
    await delay(300)

    const vsync = await measureVsync(driver)
    const traced = await withTraceLock(async () => {
      const trace = await startTrace(driver)

      await startFrameSampler(driver)
      await markStep(driver, 'waiting')
      await delay(TRACE_MS)
      await markStep(driver, 'waiting-end')
      const sample = await stopFrameSampler(driver)
      const stopped = await stopTrace(driver, trace)

      return { sample, events: stopped.events }
    })
    const traceFile = await saveTrace('perf-waiting-frames', traced.events)
    const mainThread = summarizeMainThread(traced.events)
    const frameParams = {
      frames: traced.sample.frames,
      vsync,
      longTasks: traced.sample.longTasks,
      mainThread,
    }
    const failure = frameFailure({
      ...frameParams,
      caseKey: 'waiting',
    })

    recordFrameSample({
      name: 'perf/waiting-frames',
      sample: String(width),
      frameParams,
      mainThread,
      isPass: failure === null,
    })

    console.log(`# ${formatFrameReport('waiting frames', frameParams)}`)
    console.log(`# trace ${traceFile}`)

    if (failure !== null) {
      const explanation = explainFrameFailure(traced.events, failure)

      if (explanation !== '') {
        console.log(explanation)
      }

      throw new Error(`perf/waiting-frames: ${failure}`)
    }
  } finally {
    for (const id of tools) {
      await server.api(`/api/tools/${id}`, { method: 'DELETE' }).catch(() => null)
    }

    if (generation !== null) {
      await server.api(`/api/generations/${generation.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

export const widths = [1440]

export const globs = ['src/app/globals.css', 'src/features/history/status/**', 'src/lib/use-now.ts']

export const perfWaitingCases = [
  {
    name: 'perf/waiting-frames',
    run: withPerfThrottle(waitingFramesCase),
    needsSeed: false,
    fresh: true,
    serverEnv: {
      E2E_MOCK_QUEUE_MS: '0',
      E2E_MOCK_GENERATE_MS: '600000',
      E2E_TOOL_RUN_HOLD_MS: '600000',
      E2E_SUBMIT_GRACE_MS: '60000',
    },
  },
]
