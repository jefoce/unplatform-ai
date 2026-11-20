import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const TERMINAL = new Set(['completed', 'failed', 'cancelled'])

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function tileOf(recordId) {
  return `#history-item-${recordId}`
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

async function menuLabels(driver) {
  return driver.evaluate(
    `window.__e2e.all('[data-tools-menu] [role="menuitem"]').map((node) => {
      return { label: node.innerText.trim(), isDisabled: node.disabled }
    })`,
  )
}

async function waitTool(server, recordId, role) {
  const deadline = Date.now() + WAIT_MS
  const progressing = []
  let latest = null

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const matches = tools
      .filter((entry) => {
        return entry.role === role && entry.source.recordId === recordId
      })
      .sort((left, right) => {
        return left.createdAt.localeCompare(right.createdAt)
      })
    const current = matches.at(-1) ?? null

    if (current !== null) {
      latest = current

      if (typeof current.progress === 'number') {
        const last = progressing.at(-1)

        if (last !== current.progress) {
          progressing.push(current.progress)
        }
      }

      if (TERMINAL.has(current.status)) {
        break
      }
    }

    await sleep(50)
  }

  if (latest === null || latest.status !== 'completed') {
    throw new Error(`${role} did not complete: ${JSON.stringify(latest)}`)
  }

  return { record: latest, progressing }
}

async function openVideoStage(context, record) {
  const { driver } = context
  const tile = tileOf(record.id)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Tools"]')`,
    WAIT_MS,
    'the video Tools pill',
  )
}

async function openMenu(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the video Tools menu')
}

async function runTool(driver, params) {
  const { label, panel, runSelector, closeOnRun } = params

  await openMenu(driver)
  await choose(driver, label)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(panel)})`,
    WAIT_MS,
    `the ${label} panel`,
  )
  await driver.click(`${panel} ${runSelector}`)

  if (closeOnRun) {
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(panel)})`,
      WAIT_MS,
      `the ${label} panel to close on run`,
    )
  }
}

async function waitBadge(driver, recordId, count) {
  await driver.waitFor(
    `(() => {
      const badge = document.querySelector(${JSON.stringify(`${tileOf(recordId)} [data-edit-badge]`)})
      return badge !== null && badge.innerText.trim() === ${JSON.stringify(String(count))}
    })()`,
    WAIT_MS,
    `the ${String(count)}-version badge`,
  )
}

async function videoToolsCase(context) {
  const { driver, server, width } = context
  const record = await seedVideo(server, `e2e video tools ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openVideoStage(context, record)
    await openMenu(driver)

    const labels = await menuLabels(driver)
    const names = labels.map((entry) => {
      return entry.label
    })

    if (names.join(',') !== 'Upscale,Remove background') {
      throw new Error(`Video Tools menu is ${names.join(',')}`)
    }

    if (labels.some((entry) => entry.isDisabled)) {
      throw new Error(`A video tool is disabled: ${JSON.stringify(labels)}`)
    }

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-tools-menu]')`,
      WAIT_MS,
      'the video Tools menu to close',
    )

    await runTool(driver, {
      label: 'Upscale',
      panel: '[data-upscale-popover]',
      runSelector: '[data-upscale-run]',
      closeOnRun: true,
    })

    const upscale = await waitTool(server, record.id, 'upscale_video')

    if (!upscale.progressing.some((value) => value > 0 && value < 100)) {
      throw new Error(`No per-frame progress: ${JSON.stringify(upscale.progressing)}`)
    }

    await waitBadge(driver, record.id, 2)

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-cover="true"]')
        return row !== null && row.innerText.includes('Upscale 2x') && row.querySelector('[data-version-duration]') !== null
      })()`,
      WAIT_MS,
      'the upscale row with its duration',
    )

    const afterUpscale = await server.api(`/api/edits/${record.id}`)
    const upscaleCover = afterUpscale.versions.find((entry) => {
      return entry.id === afterUpscale.coverId
    })

    if (upscaleCover === undefined || upscaleCover.label !== 'Upscale 2x') {
      throw new Error(`The upscale cover is ${JSON.stringify(upscaleCover)}`)
    }

    await runTool(driver, {
      label: 'Remove background',
      panel: '[data-matting-popover]',
      runSelector: '[data-matting-run]',
      closeOnRun: false,
    })

    const matting = await waitTool(server, record.id, 'remove_background_video')

    if (!matting.progressing.some((value) => value > 0 && value < 100)) {
      throw new Error(`No matting progress: ${JSON.stringify(matting.progressing)}`)
    }

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the matting panel to close after completion',
    )

    await waitBadge(driver, record.id, 3)

    const afterMatting = await server.api(`/api/edits/${record.id}`)
    const mattingCover = afterMatting.versions.find((entry) => {
      return entry.id === afterMatting.coverId
    })

    if (mattingCover === undefined || mattingCover.label !== 'Remove background') {
      throw new Error(`The matting cover is ${JSON.stringify(mattingCover)}`)
    }

    if (!mattingCover.hasAlpha || !mattingCover.file.endsWith('.webm')) {
      throw new Error(`The matting cover has no alpha: ${JSON.stringify(mattingCover)}`)
    }

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-cover="true"]')
        return row !== null && row.innerText.includes('Remove background') && row.querySelector('[data-version-duration]') !== null
      })()`,
      WAIT_MS,
      'the matting row with its duration',
    )

    console.log(
      `video tools ${String(width)}: badge 3, progress upscale ${upscale.progressing.join('/')} matting ${matting.progressing.join('/')}, cover ${mattingCover.file}`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const videoToolCases = [
  {
    name: 'tools/video',
    run: videoToolsCase,
  },
]
