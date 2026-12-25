import {
  clickButtonStart,
  clickWhenReady,
  dropFile,
  gotoTab,
  openApp,
  PNG_1PX,
  resetLocal,
  setPrompt,
  setView,
} from '../lib/dom.mjs'
import { seedFailedVideo, seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const DRAFT_KEY = STORAGE_KEYS.videoDraft
const SLOW_PRESET_ID = 'custom.mock-ready.minimax-h3-scale'
const SLOW_MODEL_TITLE = 'MiniMax H3'
const SLOW_MODEL_CARD = '[CU1] MiniMax H3'
const SLOW_DRAFT = {
  state: {
    presetId: SLOW_PRESET_ID,
    tab: 'frames',
    prompts: { frames: '', references: '' },
    audio: false,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    frames: { start: null, end: null },
    references: [],
    seed: null,
    modelTitle: SLOW_MODEL_TITLE,
    modelBadge: 'CU1',
    modelIcon: 'sparkles',
  },
  version: 3,
}

async function setCatalogDelay(server, ms) {
  const response = await fetch(`${server.baseUrl}/api/dev/model-catalog-delay`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ms }),
  })

  if (response.status !== 204) {
    throw new Error(`Catalog delay answered ${String(response.status)}`)
  }
}

async function modelTitleWhileLoading(context) {
  const { driver, server } = context

  await openApp(context)
  await resetLocal(driver, [DRAFT_KEY, STORAGE_KEYS.historyView])

  try {
    await setCatalogDelay(server, 2000)

    // Seed the draft before the next document boots, so a live store cannot flush over it.
    const source = `localStorage.setItem(${JSON.stringify(DRAFT_KEY)}, ${JSON.stringify(JSON.stringify(SLOW_DRAFT))})`
    const script = await driver.send('Page.addScriptToEvaluateOnNewDocument', { source })

    try {
      await driver.reload()
    } finally {
      await driver
        .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier })
        .catch(() => null)
    }

    await driver.waitFor(
      `(() => {
        const trigger = window.__e2e.all('button').find((node) => /^Model\\b/.test(node.innerText.trim()))
        return trigger !== undefined && trigger.innerText.includes(${JSON.stringify(SLOW_MODEL_CARD)})
      })()`,
      20_000,
      'the saved model title while the catalog loads',
    )

    const triggerText = await driver.evaluate(`(() => {
      const trigger = window.__e2e.all('button').find((node) => /^Model\\b/.test(node.innerText.trim()))
      return trigger === undefined ? '' : trigger.innerText
    })()`)

    if (triggerText.includes(SLOW_PRESET_ID)) {
      throw new Error(`The trigger shows the raw preset id: ${triggerText}`)
    }
  } finally {
    await setCatalogDelay(server, 0)
  }
}

async function reusePrompt(driver, outputId) {
  const menu = `#history-item-${outputId} [aria-label="More actions"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(menu)})`,
    15_000,
    'the reuse card menu',
  )
  await driver.mouseClick(menu)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.includes('Reuse prompt'))`,
    10_000,
    'the reuse menu item',
  )
  await driver.clickText('Reuse prompt')
}

async function draftsPersistAndReuse(context) {
  const { driver, server } = context

  const reuseRecord = await seedImage(server, `e2e reuse target ${String(Date.now())}`)
  const reuseOutputId = reuseRecord.outputs[0].id

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.videoDraft])

  await gotoTab(driver, 'Image')
  await setPrompt(driver, 'e2e persist image')
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await setPrompt(driver, 'e2e persist video')

  await gotoTab(driver, 'Image')
  await dropFile(driver, 'persist-ref.png', 'image/png', PNG_1PX)
  await driver.waitFor(
    `document.querySelectorAll('[data-image-references] [aria-label^="Remove "]').length === 1`,
    30_000,
    'the draft reference',
  )

  // Uploads dedupe by content, so match the restored tile by id, not by file name.
  const referenceId = await driver.evaluate(
    `document.querySelector('[data-image-references] [data-reference-id]')?.getAttribute('data-reference-id') ?? null`,
  )

  if (referenceId === null) {
    throw new Error('The draft reference has no id')
  }

  await driver.reload()
  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after reload',
  )

  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `(window.__e2e.promptText('[aria-label="Prompt"]') ?? '').includes('e2e persist video')`,
    15_000,
    'the persisted video prompt',
  )

  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `(window.__e2e.promptText('[aria-label="Prompt"]') ?? '').includes('e2e persist image')`,
    15_000,
    'the persisted image prompt',
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-image-references] [data-reference-id=${JSON.stringify(referenceId)}]')`,
    30_000,
    'the restored image reference',
  )

  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${reuseOutputId}')`,
    30_000,
    'the reuse target tile',
  )
  await reusePrompt(driver, reuseOutputId)
  await driver.waitFor(
    `!window.__e2e.exists('[data-image-references]')`,
    20_000,
    'the reused prompt to replace references',
  )
  // The editor paints the store prompt in a later frame.
  await driver.waitFor(
    `!(window.__e2e.promptText('[aria-label="Prompt"]') ?? 'e2e persist image').includes('e2e persist image')`,
    15_000,
    'the reused prompt to replace the draft prompt',
  )
}

async function videoFilterSurvivesReload(context) {
  const { driver, server, fixture } = context
  const savedVideo = fixture('savedVideo')
  const failedVideo = seedFailedVideo(server, `e2e video filter failed ${String(Date.now())}`)
  const [saved, failed] = await Promise.all([savedVideo, failedVideo])

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(failed.input.prompt)})`,
    30_000,
    'the failed video tile',
  )
  await clickButtonStart(driver, 'Filter')
  await driver.waitFor(
    `window.__e2e.exists('button[value="failed"]')`,
    10_000,
    'the failed status filter',
  )
  await clickWhenReady(driver, 'button[value="failed"]')
  await driver.waitFor(
    `!document.body.innerText.includes(${JSON.stringify(saved.input.prompt)})`,
    30_000,
    'the completed video to leave the filtered feed',
  )

  await driver.reload()
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after reload',
  )
  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(failed.input.prompt)})`,
    30_000,
    'the failed video after reload',
  )

  const isSavedHidden = await driver.evaluate(
    `!document.body.innerText.includes(${JSON.stringify(saved.input.prompt)})`,
  )

  if (!isSavedHidden) {
    throw new Error('The completed video returned after reload')
  }

  await clickButtonStart(driver, 'Filter')
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('button[value="failed"]')
      return button !== null && button.getAttribute('aria-pressed') === 'true'
    })()`,
    10_000,
    'the failed filter after reload',
  )
}

export const widths = [1440]

export const globs = ['src/features/generator/**', 'src/lib/local-store.ts']

export const persistenceCases = [
  {
    name: 'persistence/drafts-reload-reuse',
    run: draftsPersistAndReuse,
    needsSeed: false,
  },
  {
    name: 'persistence/video-filter-reload',
    run: videoFilterSurvivesReload,
    needsSeed: false,
  },
  {
    name: 'persistence/model-title-while-loading',
    run: modelTitleWhileLoading,
    needsSeed: false,
  },
]
