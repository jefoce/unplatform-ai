import { gotoTab, openApp, setPrompt, setView, tileClick } from '../lib/dom.mjs'
import {
  frameFailure,
  formatFrameReport,
  measureVsync,
  startFrameSampler,
  stopFrameSampler,
} from '../lib/perf-vsync.mjs'
import { e2eTimeScale } from '../lib/time-scale.mjs'

const SCALE = e2eTimeScale()
const WAIT_MS = 20_000
const SETTLE_MS = Math.round(1_500 / SCALE)
const IDLE_MS = Math.round(5_000 / SCALE)
const STYLE_BUDGET = 30
const LAYOUT_BUDGET = 24 // the viewer clock relayouts about four times a second
const TASK_BUDGET_MS = 250

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function metrics(driver) {
  const { metrics: rows } = await driver.send('Performance.getMetrics')

  return Object.fromEntries(
    rows.map((row) => {
      return [row.name, row.value]
    }),
  )
}

async function runningAnimations(driver) {
  return driver.evaluate(`(() => {
    return document
      .getAnimations()
      .filter((animation) => animation.playState === 'running')
      .map((animation) => animation.animationName ?? animation.id ?? 'unnamed')
  })()`)
}

/**
 * Counts style, layout, task and animation work over one idle window.
 */
async function idleWindow(driver, label) {
  await driver.waitFor(
    `document.querySelectorAll('[data-skeleton-item]').length === 0`,
    WAIT_MS,
    `the ${label} skeletons`,
  )
  await delay(SETTLE_MS)
  const vsync = await measureVsync(driver)
  await startFrameSampler(driver)
  const before = await metrics(driver)
  await delay(IDLE_MS)
  const after = await metrics(driver)
  const sample = await stopFrameSampler(driver)
  const running = await runningAnimations(driver)
  const result = {
    label,
    style: after.RecalcStyleCount - before.RecalcStyleCount,
    layout: after.LayoutCount - before.LayoutCount,
    taskMs: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
    running,
  }

  if (sample === null) {
    throw new Error(`The ${label} idle sampler recorded no frames`)
  }

  const frameParams = { frames: sample.frames, vsync, longTasks: sample.longTasks }

  console.log(`# ${formatFrameReport(`idle ${label}`, frameParams)}`)

  assert(frameFailure(frameParams) === null, `the ${label} idle dropped frames or ran a long task`)

  console.log(
    `${label}: ${String(result.style)} style, ${String(result.layout)} layout, ` +
      `${String(result.taskMs)} ms task, ${String(result.running.length)} animations ` +
      `${result.running.join(', ')}`,
  )

  assert(
    result.style <= STYLE_BUDGET,
    `the ${label} idle recalculated style ${String(result.style)} times in 5 s`,
  )
  assert(
    result.layout <= LAYOUT_BUDGET,
    `the ${label} idle laid out ${String(result.layout)} times in 5 s`,
  )
  assert(
    result.taskMs <= TASK_BUDGET_MS,
    `the ${label} idle used ${String(result.taskMs)} ms of main-thread task time in 5 s`,
  )
  assert(
    running.length === 0,
    `the ${label} idle runs ${String(running.length)} animations: ${running.join(', ')}`,
  )

  return result
}

/**
 * Waits for fonts, images and two frames, so only idle paint is measured.
 */
async function settlePaintWindow(driver) {
  await driver.evaluate(`(async () => {
    await document.fonts.ready
    await Promise.all(
      Array.from(document.images).map((image) => {
        return image.decode().catch(() => {})
      }),
    )
    await new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(resolve)
      })
    })
  })()`)
}

/**
 * Counts paint timeline events over one idle window.
 * The trace covers the whole browser, so count only the app renderer.
 */
async function paintWindow(driver, ms, baseUrl) {
  await settlePaintWindow(driver)

  const events = []
  let markComplete = () => {}
  const complete = new Promise((resolve) => {
    markComplete = resolve
  })
  const offData = driver.on('Tracing.dataCollected', (payload) => {
    events.push(...payload.value)
  })
  const offComplete = driver.on('Tracing.tracingComplete', markComplete)

  await driver.send('Tracing.start', {
    categories: 'devtools.timeline',
    transferMode: 'ReportEvents',
  })

  await driver.evaluate(
    `fetch(${JSON.stringify(`${baseUrl}/api/health?e2e-paint-marker=1`)}, { cache: 'no-store' }).catch(() => {})`,
  )

  await delay(ms)
  await driver.send('Tracing.end')
  await Promise.race([complete, delay(5_000)])
  offData()
  offComplete()

  const markerPid = events.find((event) => {
    const url = event.args?.data?.url

    return (
      event.name === 'ResourceSendRequest' && typeof url === 'string' && url.startsWith(baseUrl)
    )
  })?.pid

  return events.filter((event) => {
    const isPaint = event.name === 'Paint' || event.name === 'PrePaint'

    return isPaint && (markerPid === undefined || event.pid === markerPid)
  }).length
}

async function idleCpuCase(context) {
  const { driver, fixture, server } = context

  await fixture('savedVideo')
  await openApp(context)
  await driver.send('Performance.enable')

  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar]')`,
    WAIT_MS,
    'the image prompt bar',
  )
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled image generate',
  )
  const image = await idleWindow(driver, 'image tab')
  const paints = await paintWindow(driver, IDLE_MS, server.baseUrl)

  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel] [data-landmark="prompt-editor"]')`,
    WAIT_MS,
    'the video prompt',
  )
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await driver.waitFor(
    `document.querySelector('[data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled video generate',
  )
  const video = await idleWindow(driver, 'video tab')

  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open video details"]').length > 0`,
    WAIT_MS,
    'the video tile',
  )
  await tileClick(driver, 'Open video details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await driver.evaluate(`(() => {
    const video = document.querySelector('[role="dialog"] video')
    if (video !== null) video.pause()
  })()`)
  await delay(SETTLE_MS)
  const viewer = await idleWindow(driver, 'viewer')

  assert(paints <= 30, `the image tab painted ${String(paints)} times in 5 s`)
  console.log(`image tab paint events ${String(paints)}`)

  await driver.captureScreenshot('pass12-idle-cpu')

  console.log(
    `idle work image ${String(image.style)} style ${String(image.layout)} layout ` +
      `${String(image.taskMs)} ms, video ${String(video.style)} style ${String(video.layout)} layout ` +
      `${String(video.taskMs)} ms, viewer ${String(viewer.style)} style ${String(viewer.layout)} layout ` +
      `${String(viewer.taskMs)} ms`,
  )
}

export const widths = [1440]

export const globs = [
  'src/app/globals.css',
  'src/features/history/status/**',
  'src/features/image-generator/**',
]

export const idleCpuCases = [
  {
    name: 'cpu/idle',
    run: idleCpuCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
    solo: true,
  },
]
