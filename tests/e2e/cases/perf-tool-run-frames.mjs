import { gotoTab, openApp, pickerTab, resetLocal, setView, waitPicker } from '../lib/dom.mjs'
import { withLinuxPlatform } from '../lib/linux-agent.mjs'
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
  summarizeFrames,
  summarizeMainThread,
  withPerfThrottle,
} from '../lib/perf-vsync.mjs'
import { installedModelsDir, seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const IMAGE_RECORDS = 24
const LINUX_GLASS_IMAGES = 8
const VIDEO_RECORDS = 8
const IMAGE_BATCH = 4
const VIDEO_BATCH = 8
const MIN_VISIBLE_TILES = 6
const WAIT_MS = 240_000
const POLL_MS = 40
const TERMINAL = ['completed', 'failed', 'cancelled']
const SETTLE_MS = 250

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

const TILE_STATS = `(() => {
  const tiles = window.__e2e.all('[id^="history-item-"]')
  const height = window.innerHeight
  let visible = 0
  let black = 0
  for (const tile of tiles) {
    const rect = tile.getBoundingClientRect()
    if (rect.width === 0 || rect.bottom <= 0 || rect.top >= height) {
      continue
    }
    visible += 1
    const image = tile.querySelector('img[src*="/api/thumbs/"]')
    if (image === null || !image.complete || image.naturalWidth === 0) {
      black += 1
    }
  }
  return { visible, black, total: tiles.length }
})()`

async function seedImages(server, prefix, count) {
  const records = []

  for (let start = 0; start < count; start += IMAGE_BATCH) {
    const size = Math.min(IMAGE_BATCH, count - start)
    const batch = Array.from({ length: size }, (_, offset) => {
      return seedImage(server, `${prefix} image ${String(start + offset)}`)
    })

    records.push(...(await Promise.all(batch)))
  }

  return records
}

async function seedVideos(server, prefix, count) {
  const records = []

  for (let start = 0; start < count; start += VIDEO_BATCH) {
    const size = Math.min(VIDEO_BATCH, count - start)
    const batch = Array.from({ length: size }, (_, offset) => {
      return seedVideo(server, `${prefix} video ${String(start + offset)}`, { resolution: '480p' })
    })

    records.push(...(await Promise.all(batch)))
  }

  return records
}

async function waitVisibleTiles(driver, minVisible, label) {
  await driver.waitFor(
    `(() => {
      const stats = ${TILE_STATS}
      return stats.total >= ${String(minVisible)} && stats.visible >= ${String(minVisible)}
    })()`,
    WAIT_MS,
    `the populated ${label}`,
  )
}

async function waitImageThumbs(driver) {
  await driver.waitFor(
    `(() => {
      const stats = ${TILE_STATS}
      return stats.total >= ${String(MIN_VISIBLE_TILES)} && stats.visible >= ${String(MIN_VISIBLE_TILES)} && stats.black === 0
    })()`,
    WAIT_MS,
    'the populated image grid with thumbs',
  )
}

async function openImageGrid(context) {
  const { driver } = context

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await waitImageThumbs(driver)
}

async function openVideoList(context) {
  const { driver } = context

  await gotoTab(driver, 'Video')
  await setView(driver, 'List')
  await waitVisibleTiles(driver, 2, 'video list')
}

async function showVideoList(context) {
  const { driver } = context

  await gotoTab(driver, 'Video')
  await setView(driver, 'List')
}

async function enterUpscaleTool(driver) {
  const alreadyOpen = await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar][data-tool-mode="upscale"]') !== null`,
  )

  if (alreadyOpen) {
    return
  }

  await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-image-prompt-bar] [data-model-chip]')
    if (chip !== null) {
      chip.click()
    }
    return chip !== null
  })()`)
  await driver.waitFor(
    `document.querySelector('[data-tool-picker-row="upscale"]') !== null`,
    15_000,
    'the upscale tool row',
  )
  await driver.evaluate(`document.querySelector('[data-tool-picker-row="upscale"]').click()`)
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar][data-tool-mode="upscale"]') !== null`,
    15_000,
    'the upscale tool mode',
  )
}

async function pickGeneration(driver, index) {
  const opened = await driver.evaluate(`(() => {
    const bar = document.querySelector('[data-image-prompt-bar]')
    if (bar === null) {
      return false
    }
    const replace = [...bar.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === 'Replace'
    })
    if (replace !== undefined) {
      replace.click()
      return true
    }
    const slot = bar.querySelector('[data-tool-bar-input]')
    if (slot !== null && slot.tagName === 'BUTTON') {
      slot.click()
      return true
    }
    return false
  })()`)

  if (!opened) {
    throw new Error('The tool input slot does not open the media picker')
  }

  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `document.querySelectorAll('[data-picker-tile]').length > ${String(index)}`,
    30_000,
    'the generation tiles',
  )

  const picked = await driver.evaluate(`(() => {
    const controls = [...document.querySelectorAll('[aria-label^="Use "]')].filter((node) => !node.disabled)
    const control = controls[${String(index)}]
    if (control === undefined) {
      return false
    }
    control.click()
    return true
  })()`)

  if (!picked) {
    throw new Error(`No usable generation at index ${String(index)}`)
  }

  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar][data-tool-mode="upscale"] [data-tool-bar-input]') !== null`,
    15_000,
    'the picked source',
  )
}

async function setFourX(driver) {
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [aria-label^="Target"]') !== null`,
    15_000,
    'the target chip',
  )
  await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar] [aria-label^="Target"]').click()`,
  )
  await driver.waitFor(
    `document.querySelector('[role="radiogroup"][aria-label="Target"]') !== null`,
    10_000,
    'the target options',
  )

  const picked = await driver.evaluate(`(() => {
    const radio = [...document.querySelectorAll('[role="radiogroup"][aria-label="Target"] [role="radio"]')]
      .find((node) => {
        return [...node.querySelectorAll('span')].some((span) => {
          return span.textContent.trim() === '4x'
        })
      })
    if (radio === undefined || radio.disabled || radio.getAttribute('aria-disabled') === 'true') {
      return false
    }
    radio.click()
    return true
  })()`)

  if (!picked) {
    throw new Error('The 4x upscale target is not available')
  }

  await driver.pressKey('Escape')
  await driver.waitFor(
    `document.querySelector('[role="radiogroup"][aria-label="Target"]') === null`,
    10_000,
    'the target picker to close',
  )
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [aria-label="Target: 4x"]') !== null`,
    10_000,
    'the 4x upscale target to be selected',
  )
}

async function toolIds(server) {
  const tools = await server.api('/api/tools')

  return new Set(
    tools.map((entry) => {
      return entry.id
    }),
  )
}

async function waitRun(server, predicate, excludeIds) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const run = tools.find((entry) => {
      return entry.role === 'upscale' && !excludeIds.has(entry.id) && predicate(entry)
    })

    if (run !== undefined) {
      return run
    }

    await sleep(POLL_MS)
  }

  throw new Error('The upscale run never reached the expected state')
}

async function taskSeconds(driver) {
  const { metrics } = await driver.send('Performance.getMetrics')
  const metric = metrics.find((entry) => {
    return entry.name === 'TaskDuration'
  })

  return metric === undefined ? 0 : metric.value
}

function hasProgress(entry) {
  return typeof entry.progress === 'number' && entry.progress > 0
}

function isTerminal(entry) {
  return TERMINAL.includes(entry.status)
}

async function prepareUpscale(context, sourceIndex) {
  const { driver } = context

  await openImageGrid(context)
  await enterUpscaleTool(driver)
  await pickGeneration(driver, sourceIndex)
  await setFourX(driver)
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')
      return button !== null && button.disabled === false
    })()`,
    15_000,
    'the upscale run button',
  )
}

/**
 * Runs one discarded upscale pass so the first cold render stays out of the
 * measured window. No trace or sampler runs, so the busy injection stays off.
 */
async function warmupRun(context, params) {
  const { driver, server } = context
  const { sourceIndex, switchToVideo } = params

  await prepareUpscale(context, sourceIndex)
  const excludeIds = await toolIds(server)
  await driver.click('[data-image-prompt-bar] [data-tool-bar-primary]')

  if (switchToVideo) {
    await showVideoList(context)
  }

  const run = await waitRun(server, hasProgress, excludeIds)

  await waitRun(
    server,
    (entry) => {
      return entry.id === run.id && isTerminal(entry)
    },
    excludeIds,
  )
  await sleep(SETTLE_MS)
}

async function measureRun(context, params) {
  const { driver, server, width } = context
  const {
    label,
    sourceIndex,
    switchToVideo,
    layoutName,
    recordName = 'perf/tool-run-frames',
    throwOnFailure = true,
  } = params

  await prepareUpscale(context, sourceIndex)
  await driver.send('Performance.enable')
  const vsync = await measureVsync(driver)

  const excludeIds = await toolIds(server)
  await driver.click('[data-image-prompt-bar] [data-tool-bar-primary]')

  if (switchToVideo) {
    await showVideoList(context)
  }

  const run = await waitRun(server, hasProgress, excludeIds)
  const taskStart = await taskSeconds(driver)
  const progressAt = Date.now()
  const trace = await startTrace(driver)
  await startFrameSampler(driver)
  await markStep(driver, `${label}-progress`)

  await waitRun(
    server,
    (entry) => {
      return entry.id === run.id && isTerminal(entry)
    },
    excludeIds,
  )
  await markStep(driver, `${label}-terminal`)
  const taskEnd = await taskSeconds(driver)
  const finishedAt = Date.now()

  // A short settle keeps the sample above the one percent frame gate on a fast host.
  await sleep(SETTLE_MS)
  await markStep(driver, `${label}-settle`)

  const sample = await stopFrameSampler(driver)
  const traced = await stopTrace(driver, trace)
  const traceFile = await saveTrace(`perf-tool-run-${label}`, traced.events)

  if (sample === null || sample.frames.length === 0) {
    throw new Error(`${label}: no frames were sampled after the first progress event`)
  }

  const mainThread = summarizeMainThread(traced.events)
  const frameParams = { frames: sample.frames, vsync, longTasks: sample.longTasks, mainThread }
  const summary = summarizeFrames(sample.frames, vsync)
  const failure = frameFailure({ ...frameParams, caseKey: 'tool-run' })
  const wallSeconds = (finishedAt - progressAt) / 1000
  const cpuPercent = wallSeconds > 0 ? ((taskEnd - taskStart) / wallSeconds) * 100 : 0

  recordFrameSample({
    name: recordName,
    sample: `${layoutName} ${String(width)}`,
    frameParams,
    mainThread,
    isPass: failure === null,
  })

  console.log(
    `${recordName} ${layoutName} ${String(width)}: cpu=${cpuPercent.toFixed(1)}% ${formatFrameReport('frames', frameParams)}`,
  )

  if (failure !== null) {
    const explanation = explainFrameFailure(traced.events, failure)

    if (explanation !== '') {
      console.log(explanation)
    }

    console.log(`# trace ${traceFile}`)

    if (throwOnFailure) {
      throw new Error(`${recordName} ${layoutName}: ${failure}`)
    }
  }

  return { ...summary, cpuPercent, layoutName, runId: run.id, failure }
}

async function realToolRunFramesCase(context) {
  const { server } = context
  const suffix = String(Date.now())
  const images = await seedImages(server, `e2e real perf image ${suffix}`, IMAGE_RECORDS)

  try {
    await openApp(context)
    await resetLocal(context.driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await openImageGrid(context)

    const run = await measureRun(context, {
      label: 'real engine',
      layoutName: 'RealEngine',
      sourceIndex: 0,
      switchToVideo: false,
    })

    console.log(
      `perf/real-tool-run-frames p50=${String(run.p50)}ms p95=${String(run.p95)}ms max=${String(run.max)}ms cpu=${run.cpuPercent.toFixed(1)}%`,
    )
  } finally {
    await Promise.all(
      images.map((record) => {
        return server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => {
          return null
        })
      }),
    )
  }
}

async function toolRunFramesCase(context) {
  const { driver, server } = context
  const suffix = String(Date.now())
  const images = await seedImages(server, `e2e perf image ${suffix}`, IMAGE_RECORDS)
  const videos = await seedVideos(server, `e2e perf video ${suffix}`, VIDEO_RECORDS)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])

    await openVideoList(context)
    await openImageGrid(context)

    // Prime the grid render path once so the first run stays out of the sample.
    await warmupRun(context, { sourceIndex: 0, switchToVideo: false })

    const gridRun = await measureRun(context, {
      label: 'image grid',
      layoutName: 'ImageGrid',
      sourceIndex: 0,
      switchToVideo: false,
    })
    const listRun = await measureRun(context, {
      label: 'video list',
      layoutName: 'VideoList',
      sourceIndex: 1,
      switchToVideo: true,
    })

    console.log(
      `perf/tool-run-frames seed: images=${String(images.length)} videos=${String(videos.length)} layouts=ImageGrid,VideoList`,
    )
    console.log(
      `perf/tool-run-frames summary: ImageGrid p95=${String(gridRun.p95)}ms cpu=${gridRun.cpuPercent.toFixed(1)}% VideoList p95=${String(listRun.p95)}ms cpu=${listRun.cpuPercent.toFixed(1)}%`,
    )
  } finally {
    await Promise.all(
      [...images, ...videos].map((record) => {
        const path = videos.includes(record)
          ? `/api/generations/${record.id}`
          : `/api/images/${record.id}`

        return server.api(path, { method: 'DELETE' }).catch(() => {
          return null
        })
      }),
    )
  }
}

async function setStoredGlassAndReload(context, level, expectedApplied) {
  const { driver } = context

  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(STORAGE_KEYS.glassLevel)}, JSON.stringify({ state: { level: ${JSON.stringify(level)} }, version: 0 }))`,
  )
  await driver.reload()
  await driver.waitFor(
    `window.__e2e !== undefined && document.documentElement.dataset.os === 'linux' && document.documentElement.dataset.glass !== undefined`,
    30_000,
    'the linux glass level',
  )
  const applied = await driver.evaluate(`document.documentElement.dataset.glass`)

  if (applied !== expectedApplied) {
    throw new Error(`Linux glass ${level} applied ${String(applied)}, expected ${expectedApplied}`)
  }

  return applied
}

async function measureLinuxGlass(context, params) {
  const { server } = context
  const { level, expectedApplied, label, layoutName } = params

  const applied = await setStoredGlassAndReload(context, level, expectedApplied)
  const run = await measureRun(context, {
    label,
    sourceIndex: 0,
    switchToVideo: false,
    layoutName,
    recordName: 'perf/linux-glass-tool-run',
    throwOnFailure: false,
  })

  await server.api(`/api/tools/${run.runId}`, { method: 'DELETE' }).catch(() => {
    return null
  })
  console.log(
    `perf/linux-glass-tool-run ${level} applied=${String(applied)}: p50=${String(run.p50)}ms p95=${String(run.p95)}ms dropped=${String(run.dropped)}/${String(run.count)}`,
  )

  return { ...run, applied }
}

async function linuxGlassToolRunCase(context) {
  const { driver, server } = context
  const suffix = String(Date.now())
  const images = await seedImages(server, `e2e linux glass image ${suffix}`, LINUX_GLASS_IMAGES)

  try {
    await withLinuxPlatform(context, async () => {
      await openApp(context)
      await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
      const full = await measureLinuxGlass(context, {
        level: 'full',
        expectedApplied: 'light',
        label: 'linux glass full',
        layoutName: 'LinuxGlassFull',
      })
      const off = await measureLinuxGlass(context, {
        level: 'off',
        expectedApplied: 'off',
        label: 'linux glass off',
        layoutName: 'LinuxGlassOff',
      })

      console.log(
        `perf/linux-glass-tool-run summary: Full(applied=${String(full.applied)}) p95=${String(full.p95)}ms dropped=${String(full.dropped)}/${String(full.count)} Off p95=${String(off.p95)}ms dropped=${String(off.dropped)}/${String(off.count)}`,
      )

      if (full.failure !== null || off.failure !== null) {
        throw new Error(
          `perf/linux-glass-tool-run Full: ${String(full.failure)} Off: ${String(off.failure)}`,
        )
      }
    })
  } finally {
    await Promise.all(
      images.map((record) => {
        return server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => {
          return null
        })
      }),
    )
  }
}

export const widths = [1440]

export const globs = [
  'src/app/globals.css',
  'src/features/history/**',
  'src/features/tools/**',
  'src/features/image-generator/**',
  'src/lib/glass-store.ts',
  'src/lib/use-glass-level.ts',
]

export const perfToolRunCases = [
  {
    name: 'perf/tool-run-frames',
    run: withPerfThrottle(toolRunFramesCase),
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '3500' },
  },
  {
    name: 'perf/linux-glass-tool-run',
    run: withPerfThrottle(linuxGlassToolRunCase),
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '3500' },
  },
  ...(process.env.E2E_REAL_PERF === '1'
    ? [
        {
          name: 'perf/real-tool-run-frames',
          run: withPerfThrottle(realToolRunFramesCase),
          serverEnv: { UPSCALE_MOCK: null, UNPLATFORM_MODELS_DIR: installedModelsDir() },
        },
      ]
    : []),
]
