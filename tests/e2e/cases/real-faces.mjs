import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installedModelsDir, seedImage } from '../lib/server.mjs'

// A real Faces run on a real face photo. Enable with E2E_REAL_PERF=1.
const FACE_FIXTURE = path.join(import.meta.dirname, '..', '..', 'fixtures', 'engines', 'photo.jpg')
const P95_BUDGET_MS = 20
const WAIT_MS = 240_000
const POLL_MS = 40
const TERMINAL = ['completed', 'failed', 'cancelled']

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function startSamplerScript() {
  return `(() => {
    const perf = {
      frames: [],
      longTasks: [],
      last: performance.now(),
      running: true,
      handle: 0,
      taskObserver: null,
    }
    const tick = (now) => {
      if (!perf.running) {
        return
      }
      perf.frames.push({ at: now, ms: now - perf.last })
      perf.last = now
      perf.handle = requestAnimationFrame(tick)
    }
    perf.handle = requestAnimationFrame(tick)
    try {
      perf.taskObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          perf.longTasks.push({ at: entry.startTime, ms: Math.round(entry.duration) })
        }
      })
      perf.taskObserver.observe({ entryTypes: ['longtask'] })
    } catch {
      perf.taskObserver = null
    }
    window.__toolRunPerf = perf
    return { pageStart: performance.now(), nodeStart: Date.now() }
  })()`
}

function pageMarksOf(anchor, marks) {
  return marks.map((mark) => {
    return { name: mark.name, at: anchor.pageStart + (mark.at - anchor.nodeStart) }
  })
}

function phaseOf(frame, marks) {
  let phase = 'before-run'

  for (const mark of marks) {
    if (frame.at >= mark.at) {
      phase = mark.name
    } else {
      break
    }
  }

  return phase
}

/**
 * Buckets frame intervals by the phase marks recorded in the page so a
 * regression names the phase instead of only the percentile.
 */
function summarizeClusters(stats) {
  const marks = [...stats.marks].sort((left, right) => {
    return left.at - right.at
  })
  const buckets = new Map()

  for (const frame of stats.frames) {
    const phase = phaseOf(frame, marks)
    const list = buckets.get(phase) ?? []
    list.push(frame.ms)
    buckets.set(phase, list)
  }

  const order = ['before-run', ...marks.map((mark) => mark.name)]

  return order
    .filter((phase) => buckets.has(phase))
    .map((phase) => {
      const list = [...(buckets.get(phase) ?? [])].sort((left, right) => {
        return left - right
      })
      const at = (rank) => {
        return list[Math.min(list.length - 1, Math.floor(list.length * rank))] ?? 0
      }

      return `${phase}=n${String(list.length)}/p95 ${at(0.95).toFixed(1)}/max ${(list[list.length - 1] ?? 0).toFixed(1)}`
    })
    .join(' ')
}

/**
 * Lists the frames over budget with their offset from the first sample.
 */
function spikeList(stats) {
  const marks = [...stats.marks].sort((left, right) => {
    return left.at - right.at
  })
  const start = stats.frames[0]?.at ?? 0
  const spikes = stats.frames.filter((frame) => {
    return frame.ms > 20
  })

  if (spikes.length === 0) {
    return 'none'
  }

  const worst = [...spikes]
    .sort((left, right) => {
      return right.ms - left.ms
    })
    .slice(0, 12)
    .map((frame) => {
      return `${frame.ms.toFixed(0)}ms@${(frame.at - start).toFixed(0)}:${phaseOf(frame, marks)}`
    })
    .join(' ')

  return `${String(spikes.length)} over budget: ${worst}`
}

function stopSamplerScript() {
  return `(() => {
    const perf = window.__toolRunPerf
    if (perf === undefined) {
      return null
    }
    perf.running = false
    cancelAnimationFrame(perf.handle)
    if (perf.taskObserver !== null) {
      perf.taskObserver.disconnect()
    }
    const frames = perf.frames.slice(1)
    const sorted = frames
      .map((frame) => frame.ms)
      .sort((left, right) => left - right)
    const at = (rank) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * rank))] ?? 0
    return {
      count: sorted.length,
      p50: Number(at(0.5).toFixed(2)),
      p95: Number(at(0.95).toFixed(2)),
      max: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
      longTasks: perf.longTasks.length,
      worstLongTask: perf.longTasks.length > 0
        ? Math.max(...perf.longTasks.map((task) => task.ms))
        : 0,
      frames,
    }
  })()`
}

async function taskSeconds(driver) {
  const { metrics } = await driver.send('Performance.getMetrics')
  const metric = metrics.find((entry) => {
    return entry.name === 'TaskDuration'
  })

  return metric === undefined ? 0 : metric.value
}

function isTerminal(entry) {
  return TERMINAL.includes(entry.status)
}

async function waitToolRun(params) {
  const { server, role, predicate, excludeIds, onChange } = params
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const run = tools.find((entry) => {
      return entry.role === role && !excludeIds.has(entry.id)
    })

    if (run !== undefined) {
      await onChange?.(run)

      if (predicate(run)) {
        return run
      }
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The ${role} run never reached the expected state`)
}

async function chooseRestore(driver) {
  const result = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Restore')
    if (item === undefined) return { found: false }
    if (item.disabled) return { found: true, disabled: true, text: item.innerText }
    item.click()
    return { found: true, clicked: true }
  })()`)

  if (!result.clicked) {
    throw new Error(`Restore menu item not usable: ${JSON.stringify(result)}`)
  }
}

async function selectFaces(driver) {
  const picked = await driver.evaluate(`(() => {
    const row = [...document.querySelectorAll('[data-restore-panel] [role="radio"]')].find((node) => node.innerText.includes('Faces'))
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!picked) {
    throw new Error('The Faces restore row is missing')
  }

  await driver.waitFor(
    `(() => {
      const row = [...document.querySelectorAll('[data-restore-panel] [role="radio"]')].find((node) => node.innerText.includes('Faces'))
      return row !== undefined && row.getAttribute('aria-checked') === 'true'
    })()`,
    15_000,
    'the Faces restore row',
  )
}

async function clickRestore(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = [...document.querySelectorAll('[data-restore-panel] button')].find((node) => node.innerText.trim() === 'Restore')
    if (button === undefined || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Restore button is not usable')
  }
}

async function realFacesCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e real faces ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = `#history-item-${output.id}`

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      30_000,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, 30_000, 'the Tools pill')

    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, 30_000, 'the Tools menu')

    await chooseRestore(driver)
    await driver.waitFor(`window.__e2e.exists('[data-restore-panel]')`, 30_000, 'the restore panel')

    await selectFaces(driver)
    await driver.waitFor(
      `(() => {
        const button = [...document.querySelectorAll('[data-restore-panel] button')].find((node) => node.innerText.trim() === 'Restore')
        return button !== undefined && button.disabled === false
      })()`,
      30_000,
      'an enabled Restore button',
    )

    await driver.send('Performance.enable')
    const excludeIds = new Set(
      (await server.api('/api/tools')).map((entry) => {
        return entry.id
      }),
    )
    const taskStart = await taskSeconds(driver)
    const startedAt = Date.now()

    const anchor = await driver.evaluate(startSamplerScript())
    const marks = []

    const mark = (name) => {
      marks.push({ name, at: Date.now() })
    }

    mark('run-start')
    await clickRestore(driver)

    const seen = { running: false, progress: false, saving: false }
    const onChange = (entry) => {
      if (!seen.running && entry.status === 'running') {
        seen.running = true
        mark('engine-start')
      }

      if (!seen.progress && typeof entry.progress === 'number' && entry.progress > 0) {
        seen.progress = true
        mark('first-progress')
      }

      if (!seen.saving && entry.status === 'saving') {
        seen.saving = true
        mark('saving')
      }
    }

    const run = await waitToolRun({
      server,
      role: 'restore',
      predicate: isTerminal,
      excludeIds,
      onChange,
    })
    mark('completed')

    const health = await server.api('/api/health')
    mark('health')

    const taskEnd = await taskSeconds(driver)
    mark('metrics')
    const finishedAt = Date.now()
    const stats = await driver.evaluate(stopSamplerScript())

    if (stats === null || stats.count === 0) {
      throw new Error('No frames were sampled during the real Faces run')
    }

    const phaseStats = { frames: stats.frames, marks: pageMarksOf(anchor, marks) }
    const wallSeconds = (finishedAt - startedAt) / 1000
    const cpuPercent = wallSeconds > 0 ? ((taskEnd - taskStart) / wallSeconds) * 100 : 0

    console.log(
      `real faces ${String(width)}: p50=${String(stats.p50)}ms p95=${String(stats.p95)}ms max=${String(stats.max)}ms frames=${String(stats.count)} longTasks=${String(stats.longTasks)} cpu=${cpuPercent.toFixed(1)}% rss=${String(health.rssMb)}MB childRss=${String(health.childRssMb)}MB status=${String(run.status)}`,
    )
    console.log(`real faces ${String(width)} phases: ${summarizeClusters(phaseStats)}`)
    console.log(`real faces ${String(width)} spikes: ${spikeList(phaseStats)}`)

    if (run.status !== 'completed') {
      throw new Error(`The real Faces run ended ${String(run.status)}`)
    }

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (cover === undefined || cover.label !== 'Restore faces') {
      throw new Error(`The Faces cover is ${JSON.stringify(cover)}`)
    }

    if (stats.p95 > P95_BUDGET_MS) {
      throw new Error(
        `real faces ${String(width)}: p95 ${String(stats.p95)}ms over ${String(stats.count)} frames exceeds ${String(P95_BUDGET_MS)}ms`,
      )
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export function realFacesCasesFor(isEnabled) {
  if (!isEnabled) {
    return []
  }

  return [
    {
      name: 'real-faces',
      run: realFacesCase,
      needsSeed: false,
      serverEnv: {
        E2E_MOCK_IMAGE_FIXTURE: FACE_FIXTURE,
        UNPLATFORM_MODELS_DIR: installedModelsDir(),
        RESTORE_MOCK: null,
      },
    },
  ]
}

export const widths = [1440]

export const globs = [
  'src/server/tools/restore/**',
  'src/server/tools/onnx/**',
  'src/server/providers/mock/**',
]

export const realFacesCases = realFacesCasesFor(
  process.env.E2E_REAL_PERF === '1' || process.env.E2E_REAL_FACES === '1',
)
