import {
  clickLabelPrefix,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const PREFIX = process.env.E2E_SHOT_PREFIX?.trim() || 'glass-shots'

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(`${PREFIX}-${name}`)
  console.log(`# screenshot ${file}`)
}

async function enterToolMode(driver, tool) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, WAIT_MS, 'the tool picker')
  await driver.click(`[data-tool-picker-row="${tool}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="${tool}"]')`,
    WAIT_MS,
    'the tool mode bar',
  )
}

async function enabled(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === false`,
    WAIT_MS,
    'the enabled generate button',
  )
  await shoot(driver, 'enabled')
}

async function disabled(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === true`,
    WAIT_MS,
    'the disabled generate button',
  )
  await shoot(driver, 'disabled')
}

async function toolMode(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await enterToolMode(driver, 'upscale')
  await shoot(driver, 'tool-mode')
}

async function maskMode(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e glass shots ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'keep the subject')
    await driver.clickLabel('Mask')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
      WAIT_MS,
      'a generation tile',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask reference card',
    )
    await shoot(driver, 'mask-mode')
  } finally {
    await fetch(`${server.baseUrl}/api/images/${record.id}`, {
      method: 'DELETE',
      headers: { cookie: `upai_session=${server.token}` },
    })
  }
}

async function videoTab(context) {
  const { driver } = context

  await context.fixture('savedVideo')
  await openApp(context)
  await gotoTab(driver, 'Video')
  await shoot(driver, 'video')
}

async function island(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await shoot(driver, 'island')
}

async function viewerBadges(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Open image details"]')`,
    WAIT_MS,
    'the image details tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  await shoot(driver, 'viewer')
}

async function typing(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'A quiet cabin above')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-input]')`,
    WAIT_MS,
    'the prompt input',
  )
  await shoot(driver, 'typing')
}

async function picker(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await openImagePicker(driver)
  await shoot(driver, 'picker')
}

async function settings(context) {
  const { driver } = context

  await openApp(context)
  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the settings dialog')
  await shoot(driver, 'settings')
}

async function history(context) {
  const { driver, server } = context

  await seedVideo(server, `e2e glass history ${String(Date.now())}`)
  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-history-controls]')`,
    WAIT_MS,
    'the history controls',
  )
  await shoot(driver, 'history')
}

export const widths = [1440]

export const globs = [
  'src/features/image-generator/**',
  'src/features/workspace/**',
  'src/features/generator/**',
]

export const glassShotCases = [
  { name: 'glass-shots/enabled', run: enabled, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'glass-shots/disabled', run: disabled },
  { name: 'glass-shots/tool-mode', run: toolMode, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'glass-shots/mask-mode', run: maskMode },
  { name: 'glass-shots/video', run: videoTab },
  { name: 'glass-shots/island', run: island },
  { name: 'glass-shots/viewer', run: viewerBadges },
  { name: 'glass-shots/typing', run: typing, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'glass-shots/picker', run: picker },
  { name: 'glass-shots/settings', run: settings },
  { name: 'glass-shots/history', run: history },
]
