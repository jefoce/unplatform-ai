import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { createImageRecord } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'
import { withTraceLock } from '../lib/trace-lock.mjs'

const TRACE_MS = 2_500
const FRAME_REASON = 'Add start frame first'

/**
 * Pending effect budget from the measured trace.
 * Layout 0-1, recalc 233-238, paint 36-38, task 0.079-0.100 s.
 */
const TRACE_LIMITS = {
  layoutCount: 1,
  paintCount: 60,
  recalcStyleCount: 400,
}

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
}

/**
 * Injects one card per status tone with baked layer images for the screenshot.
 */
async function showThreeTones(driver) {
  await driver.evaluate(`(() => {
    const rootStyle = getComputedStyle(document.documentElement)
    const read = (name) => rootStyle.getPropertyValue(name).trim()
    const accent = read('--color-accent')
    const accentHi = read('--color-accent-hi')
    const waiting = read('--status-waiting')
    const failed = read('--status-failed')
    const box = 128
    const bake = (draw) => {
      const canvas = document.createElement('canvas')
      canvas.width = box
      canvas.height = box
      const context = canvas.getContext('2d')
      if (context === null) return 'none'
      draw(context)
      return 'url("' + canvas.toDataURL('image/png') + '")'
    }
    const glowImage = (color, alpha) => bake((context) => {
      const center = box / 2
      const gradient = context.createRadialGradient(center, center, 0, center, center, center)
      gradient.addColorStop(0, color)
      gradient.addColorStop(0.9, 'transparent')
      context.globalAlpha = alpha
      context.fillStyle = gradient
      context.fillRect(0, 0, box, box)
    })
    const ringImage = (stops, lineWidth, alpha) => bake((context) => {
      const center = box / 2
      const gradient = context.createConicGradient(-Math.PI / 2, center, center)
      for (const stop of stops) gradient.addColorStop(stop[0], stop[1])
      context.strokeStyle = gradient
      context.lineWidth = lineWidth
      context.globalAlpha = alpha
      context.beginPath()
      context.arc(center, center, center * 0.6, 0, Math.PI * 2)
      context.stroke()
    })
    const accentStops = [
      [0, accent],
      [1 / 3, accentHi],
      [170 / 360, '#f9f8fa'],
      [220 / 360, accentHi],
      [1, accent],
    ]
    const grayStops = [[0, waiting], [0.5, '#f9f8fa'], [1, waiting]]
    const images = {
      accent: {
        glow: glowImage(accent, 0.32),
        halo: ringImage(accentStops, 10, 0.35),
        ring: ringImage(accentStops, 5, 1),
      },
      gray: {
        glow: glowImage(waiting, 0.18),
        halo: ringImage(grayStops, 10, 0.35),
        ring: ringImage(grayStops, 5, 1),
      },
      red: {
        glow: glowImage(failed, 0.22),
        halo: null,
        ring: null,
      },
    }
    const layer = (name, backgroundImage) => {
      const node = document.createElement('div')
      node.className = 'pending-' + name
      node.style.backgroundImage = backgroundImage
      return node
    }
    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;gap:24px;padding:24px;background:#0b0b0d'
    for (const tone of ['accent', 'gray', 'red']) {
      const card = document.createElement('div')
      card.style.cssText = 'position:relative;width:320px;height:220px;border:1px solid #333;border-radius:16px;overflow:hidden'
      const effect = document.createElement('div')
      effect.className = 'pending-effect'
      effect.setAttribute('aria-hidden', '')
      const toneNode = document.createElement('div')
      toneNode.className = 'pending-tone opacity-100'
      toneNode.dataset.tone = tone
      toneNode.append(layer('glow', images[tone].glow))
      if (images[tone].ring !== null) {
        toneNode.append(layer('halo', images[tone].halo))
        toneNode.append(layer('ring', images[tone].ring))
      }
      effect.append(toneNode)
      card.append(effect)
      host.append(card)
    }
    document.body.append(host)
  })()`)
  await sleep(400)
}

/**
 * Layout, style recalc and paint counts for four pending effects over 2.5 s.
 */
async function traceEffects(driver) {
  const { frameTree } = await driver.send('Page.getFrameTree')
  const frameId = frameTree.frame.id
  const events = []
  const offData = driver.on('Tracing.dataCollected', (params) => {
    events.push(...params.value)
  })
  const complete = new Promise((resolve) => {
    const offComplete = driver.on('Tracing.tracingComplete', () => {
      offComplete()
      resolve()
    })
  })

  await driver.send('Performance.enable')

  const readMetrics = async () => {
    const { metrics } = await driver.send('Performance.getMetrics')
    const named = {}

    for (const entry of metrics) {
      named[entry.name] = entry.value
    }

    return named
  }

  const before = await readMetrics()

  await driver.send('Tracing.start', {
    categories: 'devtools.timeline',
    transferMode: 'ReportEvents',
  })
  await sleep(TRACE_MS)
  await driver.send('Tracing.end')
  await complete
  offData()

  const after = await readMetrics()
  const counts = {}
  let paintCount = 0

  for (const event of events) {
    const eventFrame = event.args?.beginData?.frame ?? event.args?.data?.frame

    // Tracing is browser wide. Another tab's events are not the app's budget.
    if (eventFrame !== undefined && eventFrame !== frameId) {
      continue
    }

    if (event.name === 'Paint') {
      paintCount += 1

      continue
    }

    counts[event.name] = (counts[event.name] ?? 0) + 1
  }

  return {
    layoutCount: after.LayoutCount - before.LayoutCount,
    recalcStyleCount: after.RecalcStyleCount - before.RecalcStyleCount,
    paintCount,
    prepaintCount: counts.PrePaint ?? 0,
    taskDuration: Number((after.TaskDuration - before.TaskDuration).toFixed(3)),
  }
}

/**
 * Moves the pointer onto the prompt editor so a history row hover layer
 * cannot sit over the generator panel.
 */
async function parkPointer(driver) {
  const point = await driver.evaluate(`(() => {
    const editor = document.querySelector('main[data-landmark="studio-main"]:not([hidden]) [data-generator-panel] [data-landmark="prompt-editor"]')
    const rect = editor === null ? null : editor.getBoundingClientRect()
    if (rect === null || rect.width === 0) return null
    return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) }
  })()`)

  if (point === null) {
    throw new Error('No prompt editor to park the pointer on')
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
}

async function pendingEffectBudgetCase(context) {
  const { driver, server } = context

  for (let index = 0; index < 4; index += 1) {
    await createImageRecord(server, `e2e pending effect ${String(index)} ${String(Date.now())}`)
  }

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft, STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[data-pending-effect]').length >= 4`,
    15_000,
    'four pending effects',
  )
  // The view switch starts a one-off color transition. Measure the steady pending effect.
  await driver.evaluate(`new Promise((resolve) => {
    let quiet = 0
    const tick = () => {
      const isBusy = document.getAnimations().some((a) => !a.animationName && a.playState === 'running')
      quiet = isBusy ? 0 : quiet + 1
      if (quiet >= 3) { resolve(true); return }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })`)

  const trace = await withTraceLock(() => {
    return traceEffects(driver)
  })

  console.log(`# pending-effect-budget trace ${JSON.stringify(trace)}`)

  const exceeded = Object.entries(TRACE_LIMITS)
    .filter(([name, limit]) => trace[name] > limit)
    .map(([name, limit]) => `${name} ${String(trace[name])} > ${String(limit)}`)

  if (exceeded.length > 0) {
    throw new Error(`Pending effect trace over budget: ${exceeded.join(', ')}`)
  }

  await shoot(driver, 'pending-effect-budget-history-toolbar-1440')
  await shoot(driver, 'pending-effect-budget-count-stepper-1440')

  await showThreeTones(driver)
  await shoot(driver, 'pending-effect-budget-three-tones-1440')

  await driver.evaluate(`(() => {
    const host = [...document.body.children].find((node) => node.querySelector !== undefined && node.querySelector('.pending-effect') !== null && node.tagName === 'DIV' && node.style.position === 'fixed')
    if (host !== undefined) host.remove()
  })()`)

  await gotoTab(driver, 'Video')

  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel] [aria-label="Start frame"]')`,
    15_000,
    'the frames tab',
  )

  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="End frame"]')`,
    10_000,
    'the end frame slot',
  )

  await parkPointer(driver)

  const focused = await driver.evaluate(`(() => {
    const label = document.querySelector('[aria-label="End frame"]')
    const trigger = label === null ? null : label.closest('[data-frame-slot-trigger]')
    if (trigger === null) return false
    trigger.focus()
    return document.activeElement === trigger
  })()`)

  if (!focused) {
    throw new Error('The end frame slot could not take focus')
  }

  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.includes(${JSON.stringify(FRAME_REASON)}))`,
    10_000,
    'the disabled frame reason tooltip',
  )

  await sleep(150)

  const placement = await driver.evaluate(`(() => {
    const tooltip = window.__e2e.all('[role="tooltip"]').find((node) => node.textContent.includes(${JSON.stringify(FRAME_REASON)}))
    const label = document.querySelector('[aria-label="End frame"]')
    const trigger = label === null ? null : label.closest('[data-frame-slot-trigger]')
    if (tooltip === undefined || trigger === null) return null
    const tip = tooltip.getBoundingClientRect()
    const slot = trigger.getBoundingClientRect()
    return {
      side: tip.top >= slot.bottom ? 'below' : 'above',
      overlapsX: tip.left < slot.right && tip.right > slot.left,
      overlapsY: tip.top < slot.bottom && tip.bottom > slot.top,
    }
  })()`)

  if (placement === null || !placement.overlapsX || placement.overlapsY) {
    throw new Error(
      `The frame reason tooltip is not anchored to the end frame slot: ${JSON.stringify(placement)}`,
    )
  }

  console.log(`# pending-effect-budget frame tooltip ${JSON.stringify(placement)}`)

  await shoot(driver, 'pending-effect-budget-frame-slot-1440')
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/status/**', 'src/app/globals.css']

export const pendingEffectBudgetCases = [
  {
    name: 'status/pending-effect-budget',
    run: pendingEffectBudgetCase,
    needsSeed: false,
    fresh: true,
    // Normal mock timings keep the four cards pending through the whole trace.
    serverEnv: { E2E_FAST: '0' },
  },
]
