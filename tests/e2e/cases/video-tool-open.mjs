import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const LONG_TASK_LIMIT_MS = 200

const TOOLS = [
  { label: 'Upscale', panel: '[data-upscale-popover]' },
  { label: 'Remove background', panel: '[data-matting-popover]' },
  { label: 'Restore', panel: '[data-restore-panel]' },
  { label: 'Smooth motion', panel: '[data-smooth-panel]' },
  { label: 'Depth map', panel: '[data-depth-panel]' },
]

function tileOf(id) {
  return `#history-item-${id}`
}

async function choose(driver, label) {
  const result = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined) return { found: false }
    if (item.disabled) return { found: true, disabled: true }
    item.click()
    return { found: true, clicked: true }
  })()`)

  if (!result.clicked) {
    throw new Error(`${label} menu item not usable: ${JSON.stringify(result)}`)
  }
}

async function openVideoStage(context, record) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the video tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Tools"]')`,
    WAIT_MS,
    'the video Tools pill',
  )
  await driver.waitFor(`window.__e2e.exists('[role="dialog"] video')`, WAIT_MS, 'the video')
}

async function measureStep(driver, name, action) {
  await driver.evaluate(`(() => {
    window.__videoToolTasks = []
    window.__videoToolObserver?.disconnect()
    window.__videoToolObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__videoToolTasks.push(entry.duration)
      }
    })
    window.__videoToolObserver.observe({ entryTypes: ['longtask'] })
  })()`)

  await action()
  const maxLongTaskMs = await driver.evaluate(`new Promise((resolve) => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.__videoToolObserver?.disconnect()
        resolve(window.__videoToolTasks.reduce((max, duration) => Math.max(max, duration), 0))
      }, 120)
    })
  })()`)

  if (maxLongTaskMs > LONG_TASK_LIMIT_MS) {
    throw new Error(`The ${name} left a ${String(Math.round(maxLongTaskMs))} ms long task`)
  }
}

async function videoToolOpenCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e video tool open ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openVideoStage(context, record)

    for (const tool of TOOLS) {
      await measureStep(driver, `${tool.label} menu open`, async () => {
        await driver.clickLabel('Tools')
        await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
      })

      await measureStep(driver, `${tool.label} open`, async () => {
        await choose(driver, tool.label)
        await driver.waitFor(
          `window.__e2e.exists(${JSON.stringify(tool.panel)})`,
          WAIT_MS,
          `the ${tool.label} panel`,
        )
      })

      await measureStep(driver, `${tool.label} close`, async () => {
        await driver.evaluate(`(() => {
          const panel = document.querySelector(${JSON.stringify(tool.panel)})
          const cancel = panel === null ? null : [...panel.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Cancel')
          cancel?.click()
        })()`)
        await driver.waitFor(
          `!window.__e2e.exists(${JSON.stringify(tool.panel)})`,
          WAIT_MS,
          `the ${tool.label} panel to close`,
        )
      })
    }

    await measureStep(driver, 'viewer Escape', async () => {
      await driver.pressKey('Escape')
      await driver.waitFor(
        `!window.__e2e.exists('[role="dialog"]')`,
        WAIT_MS,
        'the viewer to close on Escape',
      )
    })

    await driver.click(`${tileOf(record.id)} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the reopened viewer')

    await measureStep(driver, 'viewer Close', async () => {
      await driver.click('[role="dialog"] [aria-label="Close"]')
      await driver.waitFor(
        `!window.__e2e.exists('[role="dialog"]')`,
        WAIT_MS,
        'the viewer to close on its close button',
      )
    })

    console.log(`video tool open ${String(record.id)} ok`)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/player/**', 'src/features/history/**']

export const videoToolOpenCases = [
  {
    name: 'tools/video-tool-open',
    run: videoToolOpenCase,
  },
]
