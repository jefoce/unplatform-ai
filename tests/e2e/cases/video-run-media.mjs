import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(itemId) {
  return `#history-item-${itemId}`
}

function viewerExists(selector) {
  return `window.__e2e.exists(${JSON.stringify(`[role="dialog"] ${selector}`)})`
}

async function startUpscale(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === 'Upscale'
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Tools menu has no Upscale item')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel',
  )
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[data-upscale-run]')
      return button !== null && button.disabled === false
    })()`,
    WAIT_MS,
    'the upscale run button',
  )
  await driver.click('[data-upscale-run]')
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel to close',
  )
}

async function assertPausedAndHidden(driver) {
  const reading = await driver.evaluate(`(() => {
    const video = document.querySelector('[role="dialog"] video')
    if (video === null) return null
    const style = getComputedStyle(video)
    return {
      paused: video.paused,
      visibility: style.visibility,
      hiddenByRun: video.closest('[data-run-hidden="true"]') !== null,
      time: video.currentTime,
    }
  })()`)

  if (reading === null) {
    throw new Error('The viewer has no video element under the run overlay')
  }

  if (!reading.paused) {
    throw new Error('The video keeps playing under the run overlay')
  }

  if (reading.visibility !== 'hidden' || !reading.hiddenByRun) {
    throw new Error(`The video stays visible under the run overlay: ${JSON.stringify(reading)}`)
  }

  await new Promise((resolve) => {
    setTimeout(resolve, 400)
  })

  const later = await driver.evaluate(`(() => {
    const video = document.querySelector('[role="dialog"] video')
    return video === null ? null : { paused: video.paused, time: video.currentTime }
  })()`)

  if (later === null || later.time !== reading.time) {
    throw new Error(`The hidden video still advances: ${JSON.stringify(later)}`)
  }
}

async function assertVersionVideo(driver, versionId) {
  // One polled read. A poster to video swap between a wait and a separate
  // evaluate left hasMedia false, so the read only lands once media settled.
  const reading = await driver.waitFor(
    `(() => {
      const stage = document.querySelector(${JSON.stringify(`[role="dialog"] [data-version-stage="${versionId}"]`)})
      if (stage === null) return null
      const media = stage.querySelector('img, video')
      if (media === null || media.getBoundingClientRect().width <= 0) return null
      const video = stage.querySelector('video')
      if (video !== null && (!video.paused || video.currentTime !== 0)) return null
      if (stage.querySelector('[data-pending-effect]') !== null) return null
      return {
        hasMedia: true,
        paused: video === null ? true : video.paused,
        time: video === null ? 0 : video.currentTime,
        pending: false,
      }
    })()`,
    WAIT_MS,
    'the selected version media to settle at frame 0',
  )

  const stageCount = await driver.evaluate(
    `document.querySelectorAll('[role="dialog"] [data-version-stage]').length`,
  )

  if (stageCount !== 1) {
    throw new Error(`The viewer shows ${String(stageCount)} version stages, expected one`)
  }

  if (!reading.hasMedia) {
    throw new Error('The selected version shows no media')
  }

  if (!reading.paused || reading.time !== 0) {
    throw new Error(
      `The selected version video is not paused at frame 0: ${JSON.stringify(reading)}`,
    )
  }

  if (reading.pending) {
    throw new Error('The selected version still shows the run overlay')
  }
}

async function videoRunMediaCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e video run media ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the video tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] video')`,
    WAIT_MS,
    'the viewer video element',
  )

  await startUpscale(driver)
  await driver.waitFor(
    viewerExists('[data-edit-run][data-edit-run-current="true"]'),
    WAIT_MS,
    'the selected run row',
  )
  await driver.waitFor(viewerExists('[data-pending-effect]'), WAIT_MS, 'the run overlay')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] video')`,
    WAIT_MS,
    'the viewer video element',
  )

  await assertPausedAndHidden(driver)

  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"] [data-edit-run]')`,
    WAIT_MS,
    'the finished run',
  )
  let rootVersion

  try {
    rootVersion = await driver.waitFor(
      `(() => {
        const row = document.querySelector('[role="dialog"] [data-edit-version]')
        return row === null ? null : row.getAttribute('data-edit-version')
      })()`,
      WAIT_MS,
      'the root version row',
    )
  } catch (error) {
    throw new Error('The viewer has no root version row', { cause: error })
  }

  if (rootVersion === null) {
    throw new Error('The viewer has no root version row')
  }

  await driver.mouseClick(
    `[role="dialog"] [data-edit-version="${rootVersion}"] [data-version-open]`,
  )
  await assertVersionVideo(driver, rootVersion)

  console.log(`# screenshot ${await driver.captureScreenshot('video-run-media')}`)
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/list/HistoryModalVersion.tsx',
  'src/features/player/LazyVideo.tsx',
]

export const videoRunMediaCases = [
  {
    name: 'video/run-media',
    run: videoRunMediaCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '12000', UPSCALE_MOCK: '1' },
  },
]
