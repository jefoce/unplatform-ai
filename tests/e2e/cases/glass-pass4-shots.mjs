import {
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000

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

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)
  console.log(`# screenshot ${file}`)
}

async function videoTab(context) {
  const { driver } = context

  await context.fixture('savedVideo')
  await openApp(context)
  await gotoTab(driver, 'Video')
  await shoot(driver, 'pass4-after-video')
}

async function imageTab(context) {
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
  await shoot(driver, 'pass4-after-image')
}

async function imageDisabled(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')?.disabled === true`,
    WAIT_MS,
    'the disabled generate button',
  )
  await shoot(driver, 'pass4-after-image-disabled')
}

async function island(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await shoot(driver, 'pass4-after-island')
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
  await shoot(driver, 'pass4-after-viewer')
}

async function toolBar(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await enterToolMode(driver, 'upscale')
  await shoot(driver, 'pass4-after-tool-mode')
}

async function maskBar(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e pass4 shots ${String(Date.now())}`)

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
    await shoot(driver, 'pass4-after-mask-prompt')
  } finally {
    await fetch(`${server.baseUrl}/api/images/${record.id}`, {
      method: 'DELETE',
      headers: { cookie: `upai_session=${server.token}` },
    })
  }
}

export const widths = [1440]

export const globs = ['src/features/image-generator/**', 'src/features/workspace/**']

export const glassPass4ShotCases = [
  { name: 'pass4/video', run: videoTab },
  { name: 'pass4/image', run: imageTab, serverEnv: { OPENROUTER_MOCK: '1' } },
  { name: 'pass4/image-disabled', run: imageDisabled },
  { name: 'pass4/island', run: island },
  { name: 'pass4/viewer', run: viewerBadges },
  { name: 'pass4/tool-bar', run: toolBar },
  { name: 'pass4/mask-bar', run: maskBar },
]
