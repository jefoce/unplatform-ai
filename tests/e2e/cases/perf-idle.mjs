import { gotoTab, openApp, setPrompt, setView, tileClick } from '../lib/dom.mjs'
import {
  frameFailure,
  formatFrameReport,
  measureVsync,
  startFrameSampler,
  stopFrameSampler,
} from '../lib/perf-vsync.mjs'

const WAIT_MS = 20_000
const SETTLE_MS = 1_500
const IDLE_MS = 10_000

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

async function paintWindow(driver, ms) {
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
  await delay(ms)
  await driver.send('Tracing.end')
  await Promise.race([complete, delay(5_000)])
  offData()
  offComplete()

  return events.filter((event) => {
    return event.name === 'Paint' || event.name === 'PrePaint'
  }).length
}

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
  const paints = await paintWindow(driver, IDLE_MS)
  const after = await metrics(driver)
  const sample = await stopFrameSampler(driver)
  const running = await runningAnimations(driver)

  if (sample === null) {
    throw new Error(`The ${label} idle sampler recorded no frames`)
  }

  const frameParams = { frames: sample.frames, vsync, longTasks: sample.longTasks }
  const failure = frameFailure(frameParams)

  console.log(`# ${formatFrameReport(`idle ${label}`, frameParams)}`)

  if (failure !== null) {
    throw new Error(`idle ${label}: ${failure}`)
  }

  return {
    tab: label,
    style: after.RecalcStyleCount - before.RecalcStyleCount,
    layout: after.LayoutCount - before.LayoutCount,
    paint: paints,
    taskMs: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
    animations: running.length,
  }
}

async function perfIdleCase(context) {
  const { driver, fixture } = context

  await fixture('savedVideo')
  await openApp(context)
  await driver.send('Performance.enable')

  const rows = []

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
  rows.push(await idleWindow(driver, 'image'))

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
  rows.push(await idleWindow(driver, 'video'))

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
  rows.push(await idleWindow(driver, 'viewer'))

  console.table(rows)
  console.log(
    `idle ${String(IDLE_MS / 1_000)} s per tab: ` +
      rows
        .map((row) => {
          return `${row.tab} ${String(row.style)} style ${String(row.layout)} layout ${String(row.paint)} paint`
        })
        .join(', '),
  )
}

export const widths = [1440]

export const globs = ['src/app/globals.css']

export const perfIdleCases = [
  {
    name: 'perf/idle',
    run: perfIdleCase,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
