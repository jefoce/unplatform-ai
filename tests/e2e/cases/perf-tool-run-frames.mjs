import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const P95_BUDGET_MS = 20
const UPSCALE_LABEL = 'Upscale 4x'

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function chooseUpscale(driver) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  assert(clicked, 'The Upscale menu item is not usable')
}

function pickTargetScript(target) {
  return `(() => {
    const node = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((entry) => entry.innerText.trim().startsWith(${JSON.stringify(target)}))
    if (node === undefined) return false
    node.click()
    return true
  })()`
}

function startSamplerScript() {
  return `(() => {
    const perf = { frames: [], longTasks: [], last: performance.now(), running: true, handle: 0, observer: null }
    const tick = (now) => {
      if (!perf.running) return
      perf.frames.push(now - perf.last)
      perf.last = now
      perf.handle = requestAnimationFrame(tick)
    }
    perf.handle = requestAnimationFrame(tick)
    try {
      perf.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) perf.longTasks.push(Math.round(entry.duration))
      })
      perf.observer.observe({ entryTypes: ['longtask'] })
    } catch {
      perf.observer = null
    }
    window.__toolRunPerf = perf
    return true
  })()`
}

function stopSamplerScript() {
  return `(() => {
    const perf = window.__toolRunPerf
    if (perf === undefined) return null
    perf.running = false
    cancelAnimationFrame(perf.handle)
    if (perf.observer !== null) perf.observer.disconnect()
    const frames = perf.frames.slice(1).sort((left, right) => left - right)
    const at = (share) => frames[Math.min(frames.length - 1, Math.floor(frames.length * share))] ?? 0
    return {
      count: frames.length,
      p50: Number(at(0.5).toFixed(2)),
      p95: Number(at(0.95).toFixed(2)),
      max: Number((frames[frames.length - 1] ?? 0).toFixed(2)),
      longTasks: perf.longTasks.length,
      worstLongTask: perf.longTasks.length > 0 ? Math.max(...perf.longTasks) : 0,
    }
  })()`
}

async function toolRunFramesCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e 4k upscale ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  assert(output !== undefined, 'The seeded image has no saved output')

  const tile = tileOf(output.id)
  let isSampling = false

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await chooseUpscale(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover',
    )

    const picked = await driver.evaluate(pickTargetScript('4x'))

    assert(picked, 'The 4x target is missing')
    await driver.waitFor(
      `(() => {
        const button = [...document.querySelectorAll('[data-upscale-popover] button')].find((node) => node.innerText.trim() === 'Upscale')
        return button !== undefined && !button.disabled
      })()`,
      WAIT_MS,
      'an enabled Upscale button',
    )

    await driver.evaluate(startSamplerScript())
    isSampling = true
    await driver.click('[data-upscale-popover] [data-upscale-run]')

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-cover="true"]')
        return row !== null && row.innerText.includes(${JSON.stringify(UPSCALE_LABEL)})
      })()`,
      WAIT_MS,
      'the 4x cover row in the edit strip',
    )

    const stats = await driver.evaluate(stopSamplerScript())
    isSampling = false

    assert(stats !== null, 'The frame sampler collected nothing')
    assert(stats.count > 0, 'The frame sampler collected no frames')
    assert(
      stats.p95 <= P95_BUDGET_MS,
      `The tool run p95 frame time is ${String(stats.p95)} ms over ${String(stats.count)} frames`,
    )

    console.log(
      `perf/tool-run-frames: width=${String(width)} frames=${String(stats.count)} p50=${String(stats.p50)}ms p95=${String(stats.p95)}ms max=${String(stats.max)}ms longTasks=${String(stats.longTasks)} worstLongTask=${String(stats.worstLongTask)}ms`,
    )
  } finally {
    if (isSampling) {
      await driver.evaluate(stopSamplerScript()).catch(() => null)
    }

    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/history/**']

export const perfToolRunCases = [{ name: 'perf/tool-run-frames', run: toolRunFramesCase }]
