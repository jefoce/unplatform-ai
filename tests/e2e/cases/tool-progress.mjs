import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 40
const TERMINAL = ['completed', 'failed', 'cancelled']

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function tileOf(recordId) {
  return `#history-item-${recordId}`
}

async function openVideoStage(context, record) {
  const { driver } = context
  const tile = tileOf(record.id)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
}

async function chooseTool(driver, label) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const result = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!result) {
    throw new Error(`No usable ${label} menu item`)
  }
}

async function toolDone(server, recordId) {
  const tools = await server.api('/api/tools')

  return tools.some((entry) => {
    return entry.source.recordId === recordId && TERMINAL.includes(entry.status)
  })
}

async function progressCase(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, `e2e tool progress ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openVideoStage(context, record)
    await chooseTool(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel',
    )
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'the upscale run button',
    )
    await driver.click('[data-upscale-popover] [data-upscale-run]')

    const bars = []
    const rings = []
    let spinners = 0
    const deadline = Date.now() + 20_000

    while (Date.now() < deadline) {
      const state = await driver.evaluate(`(() => {
        const bar = document.querySelector('[data-upscale-popover] [role="progressbar"]')
        const spinner = document.querySelector('[data-tool-run] [role="status"]')
        const ring = document.querySelector('[data-tool-run] [role="img"]')
        return {
          bar: bar?.getAttribute('aria-valuenow') ?? null,
          hasSpinner: spinner !== null,
          ring: ring?.getAttribute('aria-label') ?? null,
        }
      })()`)

      if (state.bar !== null && !bars.includes(state.bar)) {
        bars.push(state.bar)
      }

      if (state.hasSpinner) {
        spinners += 1
      }

      if (state.ring !== null && !rings.includes(state.ring)) {
        rings.push(state.ring)
      }

      if (await toolDone(server, record.id)) {
        break
      }

      await sleep(POLL_MS)
    }

    if (bars.includes('0')) {
      throw new Error(`The upscale summary drew a 0% bar: ${bars.join(',')}`)
    }

    if (!bars.some((value) => Number(value) > 0)) {
      throw new Error(`The upscale summary never showed real progress: ${bars.join(',')}`)
    }

    const hasZeroRing = rings.some((label) => {
      return /(?:^|\s)0%$/.test(label)
    })

    if (hasZeroRing) {
      throw new Error(`A progress ring showed 0%: ${rings.join(',')}`)
    }

    if (spinners === 0) {
      throw new Error('The footer never showed a plain spinner while the run waited')
    }

    console.log(
      `tool progress ${String(width)}: bars ${bars.join('/')}, rings ${rings.join('/')}, spinners ${String(spinners)}`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**', 'src/features/generator/generate/**']

export const progressCases = [
  {
    name: 'tools/progress',
    run: progressCase,
  },
]
