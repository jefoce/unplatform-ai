import {
  clickWhenReady,
  confirmDialog,
  dropFile,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  PNG_1PX,
  resetLocal,
  setPrompt,
  setView,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, openMaskPicker, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const CONFIRM_TITLE = 'Replace the mask with a reference?'
const REUSE_TITLE = 'Replace your mask edit?'
const REUSE_KEEP = 'Keep editing'
const MASK_CARD = '[data-mask-reference-card]'
const REFERENCE_REMOVE = '[data-image-references] [aria-label^="Remove "]'

async function startMask(driver) {
  await openMaskPicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label^="Use "]').length > 0`,
    20_000,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_CARD)})`,
    WAIT_MS,
    'the mask card',
  )
}

async function resetDraft(context) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
  await setPrompt(driver, 'mask replace')
}

function regularRefCount() {
  return `[...document.querySelectorAll(${JSON.stringify(REFERENCE_REMOVE)})].filter((node) => {
    return node.getAttribute('aria-label') !== 'Remove mask'
  }).length`
}

async function waitRefs(driver, count) {
  await driver.waitFor(
    `${regularRefCount()} === ${String(count)}`,
    20_000,
    `regular image references = ${String(count)}`,
  )
}

async function waitMaskGone(driver) {
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_CARD)})`,
    15_000,
    'the mask card to clear',
  )
}

async function waitMaskThere(driver) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_CARD)})`,
    15_000,
    'the mask card to stay',
  )
}

async function expectKeptMask(driver) {
  await waitMaskThere(driver)
  await waitRefs(driver, 0)
}

async function expectReplacedMask(driver) {
  await waitRefs(driver, 1)
  await waitMaskGone(driver)
}

async function openRecordViewer(driver, record) {
  await setView(driver, 'Grid')

  const tile = `[data-demo-record="${record.id}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tile)})`,
    WAIT_MS,
    'the seeded image tile',
  )
  await clickWhenReady(driver, tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the image viewer')
}

async function clickViewerReference(driver) {
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[data-slot="toolbar"] button').find((node) => {
        return node.innerText.trim() === 'Reference'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`,
    10_000,
    'the viewer reference button',
  )
}

async function deleteRecord(server, record) {
  await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
}

/**
 * Covers a drop into mask mode with Cancel, then Replace.
 */
async function dropCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask replace drop')

  try {
    await resetDraft(context)
    await startMask(driver)

    await dropFile(driver, 'mask-drop-cancel.png', 'image/png', PNG_1PX)
    await confirmDialog(driver, CONFIRM_TITLE, 'Cancel')
    await expectKeptMask(driver)

    await dropFile(driver, 'mask-drop-replace.png', 'image/png', PNG_1PX)
    await confirmDialog(driver, CONFIRM_TITLE, 'Replace')
    await expectReplacedMask(driver)
  } finally {
    await deleteRecord(server, record)
  }
}

/**
 * Covers a paste into mask mode with Cancel, then Replace.
 */
async function pasteCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask replace paste')

  try {
    await resetDraft(context)
    await startMask(driver)

    await dropFile(driver, 'mask-paste-cancel.png', 'image/png', PNG_1PX, true)
    await confirmDialog(driver, CONFIRM_TITLE, 'Cancel')
    await expectKeptMask(driver)

    await dropFile(driver, 'mask-paste-replace.png', 'image/png', PNG_1PX, true)
    await confirmDialog(driver, CONFIRM_TITLE, 'Replace')
    await expectReplacedMask(driver)
  } finally {
    await deleteRecord(server, record)
  }
}

/**
 * Opens the reference picker and picks one generation tile.
 */
async function pickWithReferencePicker(driver) {
  await openImagePicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label^="Use "]').length > 0`,
    20_000,
    'a generation tile for the reference',
  )
  await clickWhenReady(driver, '[aria-label^="Use "]')
}

/**
 * Covers the reference picker with Cancel, then Replace.
 */
async function pickerCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask replace picker')

  try {
    await resetDraft(context)
    await startMask(driver)

    await pickWithReferencePicker(driver)
    await confirmDialog(driver, CONFIRM_TITLE, 'Cancel')
    await expectKeptMask(driver)

    await pickWithReferencePicker(driver)
    await confirmDialog(driver, CONFIRM_TITLE, 'Replace')
    await expectReplacedMask(driver)
  } finally {
    await deleteRecord(server, record)
  }
}

/**
 * Covers the history Reference button with Cancel, then Replace.
 */
async function referenceCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask replace reference')

  try {
    await resetDraft(context)
    await startMask(driver)
    await openRecordViewer(driver, record)

    await clickViewerReference(driver)
    await confirmDialog(driver, CONFIRM_TITLE, 'Cancel')
    await expectKeptMask(driver)

    await clickViewerReference(driver)
    await confirmDialog(driver, CONFIRM_TITLE, 'Replace')
    await expectReplacedMask(driver)
    await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, 15_000, 'the viewer to close')
  } finally {
    await deleteRecord(server, record)
  }
}

/**
 * Covers Reuse of a non-mask item over a mask with Cancel, then Replace.
 */
async function reuseCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask replace reuse')

  try {
    await resetDraft(context)
    await startMask(driver)
    await openRecordViewer(driver, record)

    // Reuse asks with the F copy, not the reference confirm.
    await driver.clickText('Reuse')
    await confirmDialog(driver, REUSE_TITLE, REUSE_KEEP)
    await expectKeptMask(driver)

    await driver.clickText('Reuse')
    await confirmDialog(driver, REUSE_TITLE, 'Replace')
    await waitMaskGone(driver)
  } finally {
    await deleteRecord(server, record)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/image-generator/**',
  'src/features/media-input/**',
  'src/features/generator/media-actions.ts',
  'src/features/history/actions/image-actions.ts',
  'src/ui/confirm.ts',
  'src/ui/ConfirmDialog.tsx',
]

export const maskRefReplaceCases = [
  {
    name: 'mask-ref-replace/drop',
    run: dropCase,
  },
  {
    name: 'mask-ref-replace/paste',
    run: pasteCase,
  },
  {
    name: 'mask-ref-replace/picker',
    run: pickerCase,
  },
  {
    name: 'mask-ref-replace/reference',
    run: referenceCase,
  },
  {
    name: 'mask-ref-replace/reuse',
    run: reuseCase,
  },
]
