import path from 'node:path'

import sharp from 'sharp'

import {
  clickGenerate,
  clickWhenReady,
  confirmDialog,
  gotoTab,
  openApp,
  replacePrompt,
  setPrompt,
  waitBodyText,
} from '../lib/dom.mjs'
import {
  assert,
  closeSettings,
  engineMessages,
  imageRecords,
  installedModel,
  letRunsFinish,
  openEngineSettings,
  openImageTab,
  poll,
  pressSlider,
  SECTION,
  WAIT_MS,
  waitText,
  withMlx,
} from '../lib/mlx.mjs'

const SWAP_TITLE = 'Not enough memory: this run is likely to use swap'
const LIMIT_TITLE = 'This run goes above your memory limit'

/** Long enough for a run that should not start to show up. */
const QUIET_MS = 1500

const SMALL = installedModel('small-model')

// The engine cannot stream a model it does not know, so its size decides alone.
const HEAVY = installedModel('heavy-model', { weightGb: 20, isUnverified: true })
const MIDDLE = installedModel('middle-model', { weightGb: 6, isUnverified: true })

const VIDEO = installedModel('video-model', {
  base: 'Lightricks/LTX-2.5',
  kind: 'video',
  layoutId: 'ltx-2.5',
  runtime: 'ltx-2-mlx',
  icon: 'mlx',
})

async function quiet() {
  await new Promise((resolve) => {
    setTimeout(resolve, QUIET_MS)
  })
}

/** The dialog closes with an animation, and the next one must not be mistaken for it. */
async function waitNoDialog(driver) {
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the question to close')
}

function waitImage(server, status) {
  return poll(async () => {
    const records = await imageRecords(server)

    return (
      records.find((record) => {
        return record.status === status
      }) ?? null
    )
  }, `an image that is ${status}`)
}

/** The stand-in engine waits after the second of four steps. */
function waitProgress(driver) {
  return driver.waitFor(`/\\b25%/.test(document.body.innerText)`, WAIT_MS, 'the progress')
}

/** Cancel starts nothing. Run anyway starts exactly one run. */
async function swapQuestion(context) {
  await withMlx(context, { models: [HEAVY] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openImageTab(own, HEAVY.name)
    await setPrompt(driver, 'a red wall')
    await clickGenerate(driver)
    await waitText(driver, '[role="dialog"]', 'about 23 GB and 16 GB is free')
    await waitText(driver, '[role="dialog"]', 'wear out the SSD')
    await confirmDialog(driver, SWAP_TITLE, 'Cancel')
    await waitNoDialog(driver)
    await quiet()

    assert((await imageRecords(server)).length === 0, 'Cancel still made a record')
    assert((await engineMessages(storageRoot, 'load')).length === 0, 'Cancel still loaded a model')

    await clickGenerate(driver)
    await confirmDialog(driver, SWAP_TITLE, 'Run anyway')
    await waitImage(server, 'completed')

    const runs = await engineMessages(storageRoot, 'generate')

    assert(runs.length === 1, `Run anyway started ${String(runs.length)} runs`)
  })
}

/** The user's own limit asks in other words, and a model that can stream needs no question. */
async function limitQuestion(context) {
  await withMlx(context, { models: [MIDDLE, SMALL] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openApp(own)
    await openEngineSettings(driver)
    await waitText(driver, SECTION, 'Memory limit: 24 GB (all this Mac can give)')
    await pressSlider(driver, 'Memory limit in GB', 'Home')
    await poll(async () => {
      const { memoryLimitBytes } = await server.api('/api/mlx')

      return memoryLimitBytes === 4e9 ? true : null
    }, 'the saved memory limit')
    await waitText(driver, SECTION, 'Memory limit: 4 GB')
    await closeSettings(driver)

    await openImageTab(own, MIDDLE.name)
    await setPrompt(driver, 'a red wall')
    await clickGenerate(driver)
    await waitText(driver, '[role="dialog"]', 'your limit is 4 GB')
    await confirmDialog(driver, LIMIT_TITLE, 'Cancel')
    await waitNoDialog(driver)

    await openImageTab(own, SMALL.name)
    await setPrompt(driver, 'a red wall')
    await clickGenerate(driver)
    await waitImage(server, 'completed')

    const loads = await engineMessages(storageRoot, 'load')

    assert(loads.length === 1, `Expected one loaded model, found ${String(loads.length)}`)
    assert(loads[0].stream === true, 'A model above the limit was not read from the SSD')
  })
}

/** From the model picker to a picture in History, with the engine running in between. */
async function imageRun(context) {
  await withMlx(context, { models: [SMALL] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openImageTab(own, SMALL.name)
    await setPrompt(driver, '[hold] a red wall')
    await clickGenerate(driver)
    await driver.waitFor(`window.__e2e.exists('[data-stop-run]')`, WAIT_MS, 'the running card')
    await waitProgress(driver)
    await letRunsFinish(storageRoot)

    const record = await waitImage(server, 'completed')
    const [output] = record.outputs

    await driver.waitFor(
      `[...document.querySelectorAll('#history-item-${output.id} img')].some((node) => node.complete && node.naturalWidth > 0)`,
      WAIT_MS,
      'the picture in History',
    )

    const file = path.join(storageRoot, 'images', output.file)
    const { dominant } = await sharp(file).stats()
    const [message] = await engineMessages(storageRoot, 'generate')

    assert(dominant.r > 180 && dominant.g < 90, 'History has another picture than the engine drew')
    assert(message.prompt.includes('a red wall'), 'The engine got another prompt')
    assert(message.width === output.width && message.height === output.height, 'The size differs')
  })
}

/** A stopped run leaves nothing running, a failed one says why, and the next one works. */
async function stopAndFail(context) {
  await withMlx(context, { models: [SMALL] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openImageTab(own, SMALL.name)
    await setPrompt(driver, '[hold] stop me')
    await clickGenerate(driver)
    await waitProgress(driver)
    await clickWhenReady(driver, '[data-stop-run]')
    await poll(async () => {
      const { activeCount } = await server.api('/api/images?active=1')

      return activeCount === 0 ? true : null
    }, 'the stopped run to end')

    await openImageTab(own, SMALL.name)
    await replacePrompt(driver, '[fail] a red wall')
    await clickGenerate(driver)
    await waitBodyText(driver, 'told to fail')

    // The stopped run took its engine with it, so the failed one had to load the model again.
    const loads = await engineMessages(storageRoot, 'load')

    assert(loads.length === 2, `Stop left the engine running: ${String(loads.length)} loads`)

    await openImageTab(own, SMALL.name)
    await replacePrompt(driver, 'after a failure')
    await clickGenerate(driver)
    await waitImage(server, 'completed')
  })
}

async function chooseResolution(driver, label) {
  await clickWhenReady(
    driver,
    '[data-landmark="studio-main"]:not([hidden]) [aria-label^="Resolution "]',
  )
  await driver.waitFor(
    `(() => {
      const option = [...document.querySelectorAll('[data-radix-popper-content-wrapper] button')].find((node) => node.innerText.trim().startsWith('${label}'))
      if (option === undefined) return false
      option.click()
      return true
    })()`,
    WAIT_MS,
    `the ${label} option`,
  )
}

async function videoRun(context) {
  await withMlx(context, { models: [VIDEO] }, async (own) => {
    const { driver, server, storageRoot } = own

    await openApp(own)
    await gotoTab(driver, 'Video')
    await driver.waitFor(
      `(() => {
        if (window.__e2e.exists('[aria-label="Search models"]')) return true
        window.__e2e.all('button').find((node) => /^Model\\b/.test(node.innerText.trim()))?.click()
        return false
      })()`,
      WAIT_MS,
      'the model picker',
    )
    await driver.waitFor(
      `(() => {
        const row = window.__e2e.all('button[aria-pressed]').find((node) => node.innerText.includes('${VIDEO.name}'))
        if (row === undefined || row.disabled) return false
        row.click()
        return true
      })()`,
      WAIT_MS,
      'the video model row',
    )
    await setPrompt(driver, 'a red wall')
    await chooseResolution(driver, '832×448')
    await clickGenerate(driver)

    const record = await poll(async () => {
      const { items } = await server.api('/api/generations')

      return items[0]?.status === 'completed' ? items[0] : null
    }, 'the finished clip')

    const [message] = await engineMessages(storageRoot, 'generate')

    assert(message.seconds === record.input.duration, 'The engine got another length')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${record.id}')`,
      WAIT_MS,
      'the clip in History',
    )
  })
}

export const widths = [1440]

export const globs = [
  'src/core/mlx/**',
  'src/server/mlx/**',
  'src/features/shared/confirm-mlx-memory.ts',
  'src/features/image-generator/image-submit.ts',
  'src/features/generator/generate/use-generate.ts',
  'tests/e2e/lib/mlx*',
]

export const mlxRunCases = [
  { name: 'mlx/swap-question', run: swapQuestion, needsSeed: false },
  { name: 'mlx/limit-question', run: limitQuestion, needsSeed: false },
  { name: 'mlx/image-run', run: imageRun, needsSeed: false },
  { name: 'mlx/stop-and-fail', run: stopAndFail, needsSeed: false },
  { name: 'mlx/video-run', run: videoRun, needsSeed: false },
]
