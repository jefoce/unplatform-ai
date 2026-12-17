import { gotoTab, openApp, setPrompt, setView, tileClick } from '../lib/dom.mjs'
import { explainFrameFailure, markStep, saveTrace } from '../lib/perf-attribution.mjs'
import { CI_LIMITS, MAX_SCRIPT_MS_PER_S } from '../perf-limits.mjs'
import { recordFrameSample } from '../lib/perf-metrics.mjs'
import {
  countPaints,
  frameFailure,
  formatFrameReport,
  measureVsync,
  startFrameSampler,
  startTrace,
  stopFrameSampler,
  stopTrace,
  summarizeLayout,
  summarizeMainThread,
  withPerfThrottle,
} from '../lib/perf-vsync.mjs'

const WAIT_MS = 20_000
const SETTLE_MS = 1_500
const IDLE_MS = 10_000
const VIEWER_MS = 5_000
const VIEWER_WARMUP_MS = 2_000
const SCRIPT_MS = 10_000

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
 * Mutes the mounted viewer video and presses its Play control, the same path a
 * user takes. A muted element clears the autoplay policy, and waiting for the
 * element covers the slot delay before the video mounts.
 */
async function playViewerVideo(driver) {
  await driver.waitFor(
    `document.querySelector('[role="dialog"] video') !== null`,
    WAIT_MS,
    'the viewer video element',
  )
  await driver.evaluate(`(() => {
    const video = document.querySelector('[role="dialog"] video')
    video.muted = true
    video.loop = true
  })()`)
  await driver.waitFor(
    `(() => {
      const button = window.__e2e
        .all('[role="dialog"] button')
        .find((node) => node.getAttribute('aria-label') === 'Play')
      if (button === undefined) {
        return false
      }
      button.click()
      return true
    })()`,
    WAIT_MS,
    'the viewer play control',
  )
  await driver.waitFor(
    `(() => {
      const video = document.querySelector('[role="dialog"] video')
      return video !== null && !video.paused && video.currentTime > 0
    })()`,
    WAIT_MS,
    'the playing viewer video',
  )
}

/**
 * A viewer overlay commit or a per-frame layout means the surface still works
 * while the video plays.
 */
function viewerFailure(params) {
  const { overlayCommits, scriptMsPerSec, layout, scriptLimit } = params

  if (overlayCommits > 0) {
    return `The viewer overlay committed ${String(overlayCommits)} times while the video played`
  }

  if (scriptMsPerSec > scriptLimit) {
    return `The viewer ran ${scriptMsPerSec.toFixed(2)} ms/s of script, over ${String(scriptLimit)} ms/s`
  }

  if (layout !== null && layout.p95 > 0) {
    return `The viewer laid out a frame while the video played (p95 ${String(layout.p95)} ms)`
  }

  return null
}

async function idleWindow(params) {
  const { driver, label, ms, isViewer } = params

  await driver.waitFor(
    `document.querySelectorAll('[data-skeleton-item]').length === 0`,
    WAIT_MS,
    `the ${label} skeletons`,
  )
  await delay(SETTLE_MS)

  // Let the viewer video decode and warm up before the measured window starts.
  if (isViewer) {
    await delay(VIEWER_WARMUP_MS)
  }

  const vsync = await measureVsync(driver)

  if (isViewer) {
    await driver.evaluate('window.__e2eOverlay = { commits: 0 }')
  }

  const trace = await startTrace(driver)
  await startFrameSampler(driver)
  await markStep(driver, `${label}-idle`)
  const before = await metrics(driver)
  await delay(ms)
  const after = await metrics(driver)
  await markStep(driver, `${label}-end`)
  const sample = await stopFrameSampler(driver)
  const traced = await stopTrace(driver, trace)
  const traceFile = await saveTrace(`perf-idle-${label}`, traced.events)
  const running = await runningAnimations(driver)

  if (sample === null) {
    throw new Error(`The ${label} idle sampler recorded no frames`)
  }

  // ScriptDuration is JavaScript only, so the media-thread video decode never
  // counts. Sample with the frame sampler and the trace stopped, so the
  // harness's own rAF loop is not charged to the app.
  const scriptBefore = await metrics(driver)
  await delay(SCRIPT_MS)
  const scriptAfter = await metrics(driver)

  const mainThread = summarizeMainThread(traced.events)
  const layout = summarizeLayout(traced.events)
  const paints = countPaints(traced.events)
  const frameParams = { frames: sample.frames, vsync, longTasks: sample.longTasks, mainThread }
  const failure = frameFailure({ ...frameParams, caseKey: 'idle' })
  let overlayCommits = 0

  if (isViewer) {
    overlayCommits = await driver.evaluate('window.__e2eOverlay?.commits ?? 0')
  }

  const scriptMsPerSec =
    ((scriptAfter.ScriptDuration - scriptBefore.ScriptDuration) * 1000) / (SCRIPT_MS / 1000)
  const scriptLimit =
    (Boolean(process.env.CI) ? CI_LIMITS.scriptMsPerS : null) ?? MAX_SCRIPT_MS_PER_S
  const idleFailure = isViewer
    ? viewerFailure({ overlayCommits, scriptMsPerSec, layout, scriptLimit })
    : null

  recordFrameSample({
    name: 'perf/idle',
    sample: label,
    frameParams,
    mainThread,
    overlayCommits,
    isPass: failure === null && idleFailure === null,
  })

  console.log(`# ${formatFrameReport(`idle ${label}`, frameParams)}`)
  console.log(
    `# idle ${label}: script=${scriptMsPerSec.toFixed(2)} ms/s layoutP95=${String(layout?.p95 ?? 'n/a')} ms paints=${String(paints)} overlayCommits=${String(overlayCommits)}`,
  )

  if (failure !== null) {
    const explanation = explainFrameFailure(traced.events, failure)

    if (explanation !== '') {
      console.log(explanation)
    }

    console.log(`# trace ${traceFile}`)

    throw new Error(`idle ${label}: ${failure}`)
  }

  if (idleFailure !== null) {
    const explanation = explainFrameFailure(traced.events, idleFailure)

    if (explanation !== '') {
      console.log(explanation)
    }

    console.log(`# trace ${traceFile}`)

    throw new Error(`idle ${label}: ${idleFailure}`)
  }

  return {
    tab: label,
    style: after.RecalcStyleCount - before.RecalcStyleCount,
    layout: after.LayoutCount - before.LayoutCount,
    layoutP95: layout?.p95 ?? null,
    paint: paints,
    overlayCommits,
    scriptMsPerSec: Number(scriptMsPerSec.toFixed(2)),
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
  rows.push(await idleWindow({ driver, label: 'image', ms: IDLE_MS, isViewer: false }))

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
  rows.push(await idleWindow({ driver, label: 'video', ms: IDLE_MS, isViewer: false }))

  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open video details"]').length > 0`,
    WAIT_MS,
    'the video tile',
  )
  await tileClick(driver, 'Open video details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await playViewerVideo(driver)
  rows.push(await idleWindow({ driver, label: 'viewer', ms: VIEWER_MS, isViewer: true }))

  console.table(rows)
  console.log(
    `idle windows: ` +
      rows
        .map((row) => {
          return `${row.tab} ${String(row.style)} style ${String(row.layout)} layout ${String(row.paint)} paint ${String(row.overlayCommits)} overlay commits`
        })
        .join(', '),
  )
}

export const widths = [1440]

export const globs = ['src/app/globals.css', 'src/features/player/**']

export const perfIdleCases = [
  {
    name: 'perf/idle',
    run: withPerfThrottle(perfIdleCase),
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
