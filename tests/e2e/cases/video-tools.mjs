import { spawnSync } from 'node:child_process'
import path from 'node:path'

import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installBuiltinModel, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
// The real upscale engine reached 77 percent after 58 s under shard load.
const TOOL_WAIT_MS = 120_000
const TERMINAL = new Set(['completed', 'failed', 'cancelled'])

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function ffmpegBinary() {
  const configured = process.env.FFMPEG_PATH?.trim()
  return configured === undefined || configured === '' ? 'ffmpeg' : configured
}

function coverPath(server, recordId, cover) {
  const name = cover.file.split('/').at(-1)
  return path.join(server.storageRoot, 'edits', recordId, name)
}

function coverCodec(file) {
  const result = spawnSync(ffmpegBinary(), ['-hide_banner', '-i', file], { encoding: 'utf8' })
  const match = /Video:\s*([^,\s]+)/.exec(result.stderr)
  return match?.[1] ?? ''
}

function coverPixel(file) {
  const result = spawnSync(
    ffmpegBinary(),
    [
      '-v',
      'error',
      '-i',
      file,
      '-frames:v',
      '1',
      '-vf',
      'crop=8:8:4:4,scale=1:1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-',
    ],
    { encoding: null },
  )

  if (result.status !== 0 || result.stdout.length < 3) {
    throw new Error(`Pixel sample failed: ${String(result.stderr)}`)
  }

  return [result.stdout[0], result.stdout[1], result.stdout[2]]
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
  const deadline = Date.now() + TOOL_WAIT_MS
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
  await driver.waitFor(
    `(() => {
      const button = document.querySelector(${JSON.stringify(`${panel} ${runSelector}`)})
      return button !== null && button.disabled === false
    })()`,
    WAIT_MS,
    `the ${label} run button`,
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

    if (names.join(',') !== 'Upscale,Remove background,Restore,Smooth motion,Depth map') {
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
      closeOnRun: false,
    })

    const upscale = await waitTool(server, record.id, 'upscale_video')

    if (!upscale.progressing.some((value) => value > 0 && value < 100)) {
      throw new Error(`No per-frame progress: ${JSON.stringify(upscale.progressing)}`)
    }

    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale panel to close after completion',
    )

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

    const isMattingOpen = await driver.evaluate(`window.__e2e.exists('[data-matting-popover]')`)

    if (isMattingOpen) {
      await driver.clickLabel('Tools')
    }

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

    if (mattingCover === undefined || mattingCover.label !== 'Remove background (green)') {
      throw new Error(`The matting cover is ${JSON.stringify(mattingCover)}`)
    }

    if (mattingCover.hasAlpha || !mattingCover.file.endsWith('.mp4')) {
      throw new Error(`The matting cover is not a green mp4: ${JSON.stringify(mattingCover)}`)
    }

    const file = coverPath(server, record.id, mattingCover)
    const codec = coverCodec(file)
    const [red, green, blue] = coverPixel(file)

    if (codec !== 'h264') {
      throw new Error(`The matting cover codec is ${codec}`)
    }

    if (red > 8 || green < 247 || blue > 8) {
      throw new Error(`The background pixel is ${red},${green},${blue}`)
    }

    await driver.waitFor(
      `(() => {
        const row = document.querySelector('[data-edit-version][data-edit-cover="true"]')
        return row !== null && row.innerText.includes('Remove background (green)') && row.querySelector('[data-version-duration]') !== null
      })()`,
      WAIT_MS,
      'the matting row with its duration',
    )

    await installBuiltinModel(server, 'nafnet-sidd')
    await openMenu(driver)
    await choose(driver, 'Restore')
    await driver.waitFor(
      `window.__e2e.exists('[data-restore-panel]')`,
      WAIT_MS,
      'the Restore panel',
    )

    const denoiseClicked = await driver.evaluate(`(() => {
      const row = [...document.querySelectorAll('[data-restore-panel] [data-model-option]')].find((node) => node.innerText.trim().startsWith('Denoise'))
      if (row === undefined || row.disabled) return false
      row.click()
      return true
    })()`)

    if (!denoiseClicked) {
      throw new Error('The Denoise row is not usable')
    }

    await driver.waitFor(
      `(() => {
        const button = [...document.querySelectorAll('[data-restore-panel] button')].find((node) => node.innerText.trim() === 'Restore')
        return button !== undefined && button.disabled === false
      })()`,
      WAIT_MS,
      'the Restore run button',
    )
    await driver.evaluate(`(() => {
      const button = [...document.querySelectorAll('[data-restore-panel] button')].find((node) => node.innerText.trim() === 'Restore')
      button.click()
      return true
    })()`)

    const restore = await waitTool(server, record.id, 'restore_video')

    if (!restore.progressing.some((value) => value > 0 && value < 100)) {
      throw new Error(`No Restore progress: ${JSON.stringify(restore.progressing)}`)
    }

    await waitBadge(driver, record.id, 4)

    const afterRestore = await server.api(`/api/edits/${record.id}`)
    const restoreCover = afterRestore.versions.find((entry) => {
      return entry.id === afterRestore.coverId
    })

    if (restoreCover === undefined || restoreCover.label !== 'Denoise') {
      throw new Error(`The Restore cover is ${JSON.stringify(restoreCover)}`)
    }

    await driver.pressKey('Escape')
    await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')
    await setView(driver, 'List')
    await driver.waitFor(
      `window.__e2e.exists('[data-edit-strip] [data-version-fade]')`,
      WAIT_MS,
      'the version fade past two visible rows',
    )
    await driver.captureScreenshot('video-versions-fade')

    console.log(
      `video tools ${String(width)}: badge 3, pixel ${red},${green},${blue}, codec ${codec}, progress upscale ${upscale.progressing.join('/')} matting ${matting.progressing.join('/')}, cover ${mattingCover.file}`,
    )
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/server/tools/**']

export const videoToolCases = [
  {
    name: 'tools/video',
    run: videoToolsCase,
    solo: true,
  },
]
