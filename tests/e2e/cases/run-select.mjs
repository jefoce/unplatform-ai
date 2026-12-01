import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000

function tileOf(recordId) {
  return `#history-item-${recordId}`
}

async function openStage(context, record, tab) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, tab)
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(record.id))})`,
    WAIT_MS,
    'the record tile',
  )
  await driver.click(`${tileOf(record.id)} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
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
}

function viewerExists(selector) {
  return `window.__e2e.exists(${JSON.stringify(`[role="dialog"] ${selector}`)})`
}

async function selectVersion(driver, versionId) {
  await driver.click(`[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-version-stage="${versionId}"]')`,
    WAIT_MS,
    'the selected version stage',
  )
}

async function runSelectCase(context, kind) {
  const { driver, server } = context
  const record =
    kind === 'video'
      ? await seedVideo(server, `e2e run select ${String(Date.now())}`, {
          duration: 5,
          resolution: '480p',
        })
      : await seedImage(server, `e2e run select ${String(Date.now())}`)
  const tab = kind === 'video' ? 'Video' : 'Image'

  await openStage(context, record, tab)
  await startUpscale(driver)

  await driver.waitFor(viewerExists('[data-edit-run]'), WAIT_MS, 'the pending run row')

  const rootVersion = await driver.evaluate(`(() => {
    const row = document.querySelector('[role="dialog"] [data-edit-version]')
    return row === null ? null : row.getAttribute('data-edit-version')
  })()`)

  if (rootVersion === null) {
    throw new Error('The viewer has no root version')
  }

  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-upscale-popover]')`,
    WAIT_MS,
    'the upscale panel to close',
  )

  await selectVersion(driver, rootVersion)

  if (await driver.evaluate(viewerExists('[data-pending-effect]'))) {
    throw new Error('The selected version still shows the run ring')
  }

  const runId = await driver.evaluate(`(() => {
    const row = document.querySelector('[role="dialog"] [data-edit-run]')
    return row === null ? null : row.getAttribute('data-edit-run')
  })()`)

  await driver.click(`[role="dialog"] [data-edit-run="${runId}"] [data-run-open]`)

  await driver.waitFor(
    viewerExists('[data-edit-run][data-edit-run-current="true"]'),
    WAIT_MS,
    'the selected run row',
  )
  await driver.waitFor(viewerExists('[data-pending-effect]'), WAIT_MS, 'the run ring on the media')

  console.log(`# screenshot ${await driver.captureScreenshot(`run-select-${kind}-running`)}`)

  await driver.waitFor(`!${viewerExists('[data-edit-run]')}`, WAIT_MS, 'the finished run row')
  await driver.waitFor(
    viewerExists('[data-edit-version][data-edit-current="true"]'),
    WAIT_MS,
    'the new version selected',
  )

  const currentLabel = await driver.evaluate(`(() => {
    const row = document.querySelector('[role="dialog"] [data-edit-version][data-edit-current="true"]')
    return row === null ? '' : row.innerText
  })()`)

  if (!currentLabel.includes('Upscale')) {
    throw new Error(`The selected version is ${currentLabel}`)
  }
}

function imageCase(context) {
  return runSelectCase(context, 'image')
}

function videoCase(context) {
  return runSelectCase(context, 'video')
}

export const widths = [1440]

export const globs = [
  'src/features/history/details/**',
  'src/features/history/list/HistoryModalMedia.tsx',
  'src/features/shared/history-version-store.ts',
]

export const runSelectCases = [
  {
    name: 'run-select/image',
    run: imageCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '4000' },
  },
  {
    name: 'run-select/video',
    run: videoCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '4000' },
  },
]
