import fs from 'node:fs/promises'

import {
  captureDpr2,
  clearPrompt,
  confirmDialog,
  dropFile,
  gotoTab,
  openApp,
  resetLocal,
  setPrompt,
} from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const CHIP =
  'main[data-landmark="studio-main"]:not([hidden]) [data-prompt-editor] [data-beautiful-mention]'
const IMAGE_BADGE = '[data-image-prompt-input] [data-prompt-error] [data-error-indicator]'
const IMAGE_ERROR_SLOT = '[data-image-prompt-input] [data-prompt-error]'
const VIDEO_BADGE = '[data-prompt-card] [data-prompt-error] [data-error-indicator]'
const VIDEO_ERROR_SLOT = '[data-prompt-card] [data-prompt-error]'
const REF_BASE64 = (
  await fs.readFile(new URL('../../fixtures/matting/subject-320.png', import.meta.url))
).toString('base64')

function removeSelector(box) {
  return `${box} [aria-label^="Remove "]`
}

async function promptText(driver) {
  return driver.evaluate(`window.__e2e.promptText('[aria-label="Prompt"]')`)
}

async function waitReady(driver, options) {
  const { box, prompt } = options

  await setPrompt(driver, prompt)
  await dropFile(driver, 'clear-ref.png', 'image/png', REF_BASE64)
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(removeSelector(box))}).length === 1`,
    30_000,
    'the draft reference',
  )
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(CHIP)}).length === 1`,
    15_000,
    'the mention chip',
  )
}

async function waitCleared(driver, box) {
  await driver.waitFor(
    `(window.__e2e.promptText('[aria-label="Prompt"]') ?? '').trim() === ''`,
    10_000,
    'the cleared prompt',
  )
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(removeSelector(box))}).length === 0`,
    15_000,
    'the cleared references',
  )
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(CHIP)}).length === 0`,
    10_000,
    'the cleared mention chip',
  )
}

async function waitRestored(driver, options) {
  const { box, before } = options

  await driver.waitFor(
    `(window.__e2e.promptText('[aria-label="Prompt"]') ?? '') === ${JSON.stringify(before)}`,
    10_000,
    'the restored prompt',
  )
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(removeSelector(box))}).length === 1`,
    15_000,
    'the restored reference',
  )
  await driver.waitFor(
    `document.querySelectorAll(${JSON.stringify(CHIP)}).length === 1`,
    10_000,
    'the restored mention chip',
  )
}

async function waitNoPromptError(driver, options) {
  const { badgeSelector, slotSelector, state, label } = options

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(badgeSelector)})`,
    10_000,
    `the ${state} ${label} prompt badge`,
  )
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(slotSelector)})`,
    10_000,
    `the ${state} ${label} prompt error slot`,
  )
}

async function waitManualPromptBadge(driver, options) {
  const { badgeSelector, label } = options
  const condition = `(() => {
    const badge = document.querySelector(${JSON.stringify(badgeSelector)})
    return badge?.getAttribute('aria-label') === '1 errors' && badge.textContent?.trim() === '1'
  })()`

  await driver.waitFor(condition, 10_000, `the manually cleared ${label} prompt badge`)
}

async function clearAndUndo(context, options) {
  const { driver, width, height } = context
  const { box, badgeSelector, slotSelector, label, prompt } = options

  await driver.clickLabel('Clear prompt and inputs')
  await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
  await waitCleared(driver, box)
  await waitNoPromptError(driver, { badgeSelector, slotSelector, state: 'cleared', label })
  await captureDpr2({ driver, width, height, name: `prompt-clear-${label}-${String(width)}` })

  // The proof capture waits out the clear toast, so refill the draft to test Undo.
  await waitReady(driver, { box, prompt })
  const before = await promptText(driver)

  await driver.clickLabel('Clear prompt and inputs')
  await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
  await waitCleared(driver, box)
  await waitNoPromptError(driver, { badgeSelector, slotSelector, state: 'cleared', label })
  await driver.clickText('Undo')
  await waitRestored(driver, { box, before })
  await waitNoPromptError(driver, { badgeSelector, slotSelector, state: 'restored', label })

  await clearPrompt(driver)
  await waitManualPromptBadge(driver, { badgeSelector, label })
}

async function clearUndoBothTabs(context) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.videoDraft])

  await gotoTab(driver, 'Image')
  await waitReady(driver, {
    box: '[data-image-references]',
    prompt: 'e2e clear image @Image 1',
  })
  await clearAndUndo(context, {
    box: '[data-image-references]',
    badgeSelector: IMAGE_BADGE,
    slotSelector: IMAGE_ERROR_SLOT,
    label: 'image',
    prompt: 'e2e clear image @Image 1',
  })

  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await waitReady(driver, {
    box: '[data-references-box]',
    prompt: 'e2e clear video @Image 1',
  })
  await clearAndUndo(context, {
    box: '[data-references-box]',
    badgeSelector: VIDEO_BADGE,
    slotSelector: VIDEO_ERROR_SLOT,
    label: 'video',
    prompt: 'e2e clear video @Image 1',
  })
}

async function placeholderOf(driver) {
  return driver.evaluate(`(() => {
    const root =
      document.querySelector('main[data-landmark="studio-main"]:not([hidden])') ?? document
    const placeholder = root.querySelector('[data-prompt-editor] p.pointer-events-none')
    return placeholder === null ? null : placeholder.textContent
  })()`)
}

async function placeholders(context) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await gotoTab(driver, 'Video')
  await driver.waitFor(`window.__e2e.exists('[aria-label="Prompt"]')`, 15_000, 'the video prompt')

  const frames = await placeholderOf(driver)

  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    15_000,
    'the video references box',
  )

  const references = await placeholderOf(driver)

  await gotoTab(driver, 'Image')
  await driver.waitFor(`window.__e2e.exists('[aria-label="Prompt"]')`, 15_000, 'the image prompt')

  const image = await placeholderOf(driver)

  console.log(`# placeholders ${JSON.stringify({ frames, references, image })}`)

  if (frames !== 'Describe your video..') {
    throw new Error(`The frames placeholder is ${JSON.stringify(frames)}`)
  }

  if (references !== 'Describe your video: @Image 1, @Video 1, @Audio 1..') {
    throw new Error(`The references placeholder is ${JSON.stringify(references)}`)
  }

  if (image !== 'Describe your image: @Image 1, @Image 2..') {
    throw new Error(`The image placeholder is ${JSON.stringify(image)}`)
  }
}

async function iconBoxes(context) {
  const { driver } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-toggle]') && window.__e2e.exists('[data-add-reference]')`,
    30_000,
    'both prompt bar icons',
  )

  const readBoxes = `(() => {
    const box = (selector) => {
      const node = document.querySelector(selector)
      if (node === null) return null
      const rect = node.getBoundingClientRect()
      return { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
    }
    return { mask: box('[data-mask-toggle]'), reference: box('[data-add-reference]') }
  })()`

  const first = await driver.evaluate(readBoxes)

  await new Promise((resolve) => {
    setTimeout(resolve, 1000)
  })

  const later = await driver.evaluate(readBoxes)

  if (
    first.mask === null ||
    first.reference === null ||
    later.mask === null ||
    later.reference === null
  ) {
    throw new Error(`Missing icon boxes: ${JSON.stringify({ first, later })}`)
  }

  const isSameBox = (a, b) => {
    return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
  }

  if (!isSameBox(first.mask, later.mask)) {
    throw new Error(`Mask icon moved: ${JSON.stringify({ first: first.mask, later: later.mask })}`)
  }

  if (!isSameBox(first.reference, later.reference)) {
    throw new Error(
      `Reference icon moved: ${JSON.stringify({ first: first.reference, later: later.reference })}`,
    )
  }

  if (first.mask.w !== first.reference.w || first.mask.h !== first.reference.h) {
    throw new Error(
      `Icon sizes differ: ${JSON.stringify({ mask: first.mask, reference: first.reference })}`,
    )
  }

  if (first.mask.y !== first.reference.y) {
    throw new Error(
      `Icon rows differ: ${JSON.stringify({ mask: first.mask, reference: first.reference })}`,
    )
  }

  console.log(
    `# icon boxes mask ${JSON.stringify(first.mask)} reference ${JSON.stringify(first.reference)}`,
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/prompt/**',
  'src/features/image-generator/**',
  'src/features/shared/ClearDraftButton.tsx',
  'src/features/shared/GenerateButton.tsx',
  'src/features/shared/generate-button-content.tsx',
  'src/features/shared/use-submit-gate.ts',
]

export const promptCases = [
  {
    name: 'prompt/clear-undo',
    run: clearUndoBothTabs,
  },
  {
    name: 'prompt/icon-boxes',
    run: iconBoxes,
  },
  {
    name: 'prompt/placeholders',
    run: placeholders,
  },
]
