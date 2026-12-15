import {
  confirmDialog,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  selectLocalImageModel,
  selectMaskToolsImageModel,
} from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const EDITOR_READY = '[data-mask-editor] [data-mask-bar][data-mask-ready="true"]'

async function seedCleanupImages(server, label) {
  const records = []

  for (let index = 0; index < 3; index += 1) {
    records.push(await seedImage(server, `${label} image ${String(index + 1)}`))
  }

  return records
}

async function deleteSeeded(server, records) {
  for (const record of records) {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function startCleanBar(context, prompt) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
  await setPrompt(driver, prompt)
}

async function pickFirstMaskPrimary(driver) {
  await openMaskPicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length >= 3`,
    20_000,
    'the generation tiles',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask reference card',
  )
}

async function openMaskEditorReady(driver) {
  await driver.clickLabel('Open mask')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(EDITOR_READY)})`,
    WAIT_MS,
    'the ready mask editor',
  )
}

async function clickMaskTile(driver, index) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[data-mask-picker] [data-picker-tile] button[aria-pressed]')[${String(index)}]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No mask picker tile at index ${String(index)}`)
  }
}

async function addLayerReference(driver) {
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 3`,
    15_000,
    'the mask picker tiles',
  )
  await clickMaskTile(driver, 1)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
    15_000,
    'the layer reference',
  )
}

async function applyAndSettle(driver) {
  await applyMaskEditor(driver)
  await driver.waitForIdle()
}

async function readPromptText(driver) {
  return driver.evaluate(`window.__e2e.promptText('[aria-label="Prompt"]')`)
}

async function assertMaskGoneFromBar(driver) {
  const state = await driver.evaluate(`({
    hasCard: window.__e2e.exists('[data-mask-reference-card]'),
    linked: window.__e2e.all('[data-mask-linked-refs] img').length,
    count: document.querySelector('[data-mask-ref-count]')?.innerText ?? null,
  })`)

  if (state.hasCard || state.linked > 0 || state.count !== null) {
    throw new Error(`The bar kept mask state: ${JSON.stringify(state)}`)
  }
}

async function assertNoAreaLine(driver) {
  const prompt = await readPromptText(driver)

  if (/Area \d+ \(/.test(prompt)) {
    throw new Error(`The prompt kept an area line: ${JSON.stringify(prompt)}`)
  }
}

async function assertEmptyEditor(driver) {
  const state = await driver.evaluate(`({
    hint: window.__e2e.exists('[data-mask-hint]'),
    refs: window.__e2e.all('[data-mask-layer-ref]').length,
    rects: window.__e2e.all('[data-mask-area-rect]').length,
  })`)

  if (!state.hint || state.refs !== 0 || state.rects !== 0) {
    throw new Error(`The fresh editor kept leftovers: ${JSON.stringify(state)}`)
  }
}

async function captureDpr2(driver, context, name) {
  const { width, height } = context

  await driver.setViewport(width, height, 2)
  await driver.waitFor(`window.devicePixelRatio === 2`, 10_000, 'the DPR 2 viewport')
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(width)}`)}`)
  await driver.setViewport(width, height, 1)
}

async function clearCase(context) {
  const { driver, server } = context
  const records = await seedCleanupImages(server, 'cleanup clear')

  try {
    await startCleanBar(context, 'cleanup clear')
    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await addLayerReference(driver)
    await applyAndSettle(driver)

    await driver.clickLabel('Clear prompt and inputs')
    await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the cleared mask card',
    )
    await driver.waitForIdle()
    await assertMaskGoneFromBar(driver)
    await assertNoAreaLine(driver)
    await captureDpr2(driver, context, 'mask-cleanup-clear')

    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await assertEmptyEditor(driver)
    console.log(`mask cleanup clear ${String(context.width)}: bar and editor clean`)
  } finally {
    await deleteSeeded(server, records)
  }
}

async function replaceSourceCase(context) {
  const { driver, server } = context
  const records = await seedCleanupImages(server, 'cleanup replace')

  try {
    await startCleanBar(context, 'cleanup replace')
    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await addLayerReference(driver)
    await applyAndSettle(driver)

    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length >= 3`,
      20_000,
      'the replacement tiles',
    )
    const clicked = await driver.evaluate(`(() => {
      const buttons = window.__e2e.all('button').filter((node) => {
        return (node.getAttribute('aria-label') ?? '').startsWith('Use ')
      })
      const button = buttons[buttons.length - 1]
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!clicked) {
      throw new Error('No replacement tile')
    }

    await confirmDialog(driver, 'Replace the current mask?', 'Replace')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the replaced mask card',
    )
    await driver.waitForIdle()

    const linked = await driver.evaluate(`window.__e2e.all('[data-mask-linked-refs] img').length`)

    if (linked !== 0) {
      throw new Error(`Replacing the source kept ${String(linked)} linked refs`)
    }

    const refCount = await driver.evaluate(
      `document.querySelector('[data-mask-ref-count]')?.innerText ?? ''`,
    )

    if (!refCount.startsWith('Refs 0/')) {
      throw new Error(`Replacing the source kept the ref count: ${refCount}`)
    }

    await assertNoAreaLine(driver)
    await openMaskEditorReady(driver)
    await assertEmptyEditor(driver)
    await captureDpr2(driver, context, 'mask-cleanup-replace')
    console.log(`mask cleanup replace ${String(context.width)}: new source doc only`)
  } finally {
    await deleteSeeded(server, records)
  }
}

async function removeReferenceCase(context) {
  const { driver, server } = context
  const records = await seedCleanupImages(server, 'cleanup remove ref')

  try {
    await startCleanBar(context, 'cleanup remove ref')
    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await addLayerReference(driver)
    await applyAndSettle(driver)
    await openMaskEditorReady(driver)

    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the restored layer reference',
    )
    const removed = await driver.evaluate(`(() => {
      const button = window.__e2e.all('[aria-label^="Remove reference from layer"]')[0]
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    if (!removed) {
      throw new Error('No remove-reference control')
    }

    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 0`,
      15_000,
      'the removed layer reference',
    )
    await applyAndSettle(driver)

    const linked = await driver.evaluate(`window.__e2e.all('[data-mask-linked-refs] img').length`)

    if (linked !== 0) {
      throw new Error(`The bar kept ${String(linked)} linked refs`)
    }

    const refCount = await driver.evaluate(
      `document.querySelector('[data-mask-ref-count]')?.innerText ?? ''`,
    )

    if (!refCount.startsWith('Refs 0/')) {
      throw new Error(`The ref count kept the removed ref: ${refCount}`)
    }

    await openMaskEditorReady(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1`,
      15_000,
      'the kept mask area',
    )
    const kept = await driver.evaluate(`window.__e2e.all('[data-mask-layer-ref]').length`)

    if (kept !== 0) {
      throw new Error(`The fresh editor revived the removed ref: ${String(kept)}`)
    }

    await captureDpr2(driver, context, 'mask-cleanup-remove-reference')
    console.log(`mask cleanup remove reference ${String(context.width)}: mask kept without ref`)
  } finally {
    await deleteSeeded(server, records)
  }
}

async function switchModelCase(context) {
  const { driver, server } = context
  const records = await seedCleanupImages(server, 'cleanup switch model')

  try {
    await startCleanBar(context, 'cleanup switch model')
    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await addLayerReference(driver)
    await applyAndSettle(driver)

    await selectMaskToolsImageModel(driver)
    await driver.waitForIdle()

    const barState = await driver.evaluate(`({
      card: window.__e2e.exists('[data-mask-reference-card]'),
      count: document.querySelector('[data-mask-ref-count]')?.innerText ?? '',
    })`)

    if (!barState.card || !barState.count.startsWith('Refs 1/')) {
      throw new Error(`The switched model kept stale bar state: ${JSON.stringify(barState)}`)
    }

    await openMaskEditorReady(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the switched mask draft',
    )
    await captureDpr2(driver, context, 'mask-cleanup-switch-model')
    console.log(`mask cleanup switch model ${String(context.width)}: draft kept consistent`)
  } finally {
    await deleteSeeded(server, records)
  }
}

async function reuseCase(context) {
  const { driver, server } = context
  const plain = await seedImage(server, 'cleanup reuse plain prompt')
  const records = await seedCleanupImages(server, 'cleanup reuse')

  try {
    await startCleanBar(context, 'cleanup reuse mask')
    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await addLayerReference(driver)
    await applyAndSettle(driver)

    await setView(driver, 'Grid')
    const tile = `[data-demo-record="${plain.id}"]`

    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the reuse card',
    )
    await driver.click(tile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await driver.clickText('Reuse')
    await confirmDialog(driver, 'Replace your mask edit?', 'Replace')
    await driver.waitFor(
      `(window.__e2e.promptText('[aria-label="Prompt"]') ?? '').includes('cleanup reuse plain prompt')`,
      WAIT_MS,
      'the reused prompt',
    )
    await driver.waitFor(
      `!window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the reused bar without a mask',
    )
    await assertMaskGoneFromBar(driver)
    await assertNoAreaLine(driver)
    await captureDpr2(driver, context, 'mask-cleanup-reuse')

    await pickFirstMaskPrimary(driver)
    await openMaskEditorReady(driver)
    await assertEmptyEditor(driver)
    console.log(`mask cleanup reuse ${String(context.width)}: bar and editor clean`)
  } finally {
    await deleteSeeded(server, [plain, ...records])
  }
}

export const widths = [1440]

export const globs = [
  'src/features/tools/mask/**',
  'src/features/image-generator/**',
  'src/features/shared/mask-*.ts',
  'src/features/generator/references/**',
  'src/features/history/actions/**',
]

export const maskCleanupCases = [
  { name: 'mask-cleanup/clear', run: clearCase },
  { name: 'mask-cleanup/replace-source', run: replaceSourceCase },
  { name: 'mask-cleanup/remove-reference', run: removeReferenceCase },
  { name: 'mask-cleanup/switch-model', run: switchModelCase },
  { name: 'mask-cleanup/reuse', run: reuseCase },
]
