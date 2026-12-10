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

    const panel = await driver.evaluate(`(() => {
      const footer = document.querySelector('[data-upscale-popover] [data-tool-panel-footer]')
      if (footer === null) return null
      const button = footer.querySelector('[data-upscale-run]')
      return {
        hasSpinner: footer.querySelector('[role="status"]') !== null,
        hasRing: footer.querySelector('[role="img"]') !== null,
        hasBar: footer.querySelector('[role="progressbar"]') !== null,
        buttonDisabled: button === null ? null : button.disabled,
        buttonText: footer.innerText,
      }
    })()`)

    if (panel === null) {
      throw new Error('The upscale panel closed before the run was observable')
    }

    if (panel.hasSpinner || panel.hasRing || panel.hasBar) {
      throw new Error(`The tool panel drew run progress: ${JSON.stringify(panel)}`)
    }

    if (panel.buttonDisabled !== false) {
      throw new Error('The verb button is not enabled after the queued start')
    }

    if (panel.buttonText.includes('%')) {
      throw new Error(`The tool panel button shows a percent: ${panel.buttonText}`)
    }

    const percentText = []
    let sawRing = false
    const deadline = Date.now() + 20_000

    while (Date.now() < deadline) {
      const state = await driver.evaluate(`(() => {
        const row = document.querySelector('[data-edit-run]')
        if (row === null) return null
        const detail = [...row.querySelectorAll('p')].map((node) => node.innerText).join(' ')
        return {
          ring: row.querySelector('[role="img"]') !== null,
          detail,
        }
      })()`)

      if (state !== null && state.ring) {
        sawRing = true
        const match = /(\d+)%/.exec(state.detail)

        if (match !== null && !percentText.includes(match[1])) {
          percentText.push(match[1])
        }
      }

      if (await toolDone(server, record.id)) {
        break
      }

      await sleep(POLL_MS)
    }

    if (!sawRing) {
      throw new Error('The version row never showed a progress ring')
    }

    if (!percentText.some((value) => Number(value) > 0)) {
      throw new Error(`The version row never showed a real percent: ${percentText.join(',')}`)
    }

    if (percentText.length < 2) {
      throw new Error(`The version row percent did not move: ${percentText.join(',')}`)
    }

    console.log(
      `tool progress ${String(width)}: version row percent ${percentText.join('/')} with no panel spinner`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/generator/generate/**',
  'src/server/tools/video/raw-upscale.ts',
]

export const progressCases = [
  {
    name: 'tools/progress',
    run: progressCase,
    serverEnv: { VIDEO_TOOL_MOCK: '1', UPSCALE_MOCK: '1', E2E_TOOL_FRAME_HOLD_MS: '30' },
  },
]
