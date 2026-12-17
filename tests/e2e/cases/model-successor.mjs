import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MODEL_CHIP = '[data-demo-model-trigger="image"]'
const DEPRECATED_ID = 'gpt-image-2.5-flare'
const SUCCESSOR_TITLE = 'GPT Image 2.6 Flare'
const DEPRECATED_DRAFT = {
  state: {
    presetId: DEPRECATED_ID,
    prompt: '',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: 'high',
    background: 'transparent',
    references: [],
    seed: null,
  },
  version: 1,
}

function modelChipText(driver) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector(${JSON.stringify(MODEL_CHIP)})
    return chip === null ? null : chip.innerText
  })()`)
}

async function waitForSuccessorChip(driver, label) {
  await driver.waitFor(
    `(() => {
      const chip = document.querySelector(${JSON.stringify(MODEL_CHIP)})
      return chip !== null && chip.innerText.includes(${JSON.stringify(SUCCESSOR_TITLE)})
    })()`,
    WAIT_MS,
    label,
  )

  const text = await modelChipText(driver)

  if (text === null || text.includes('2.5 Flare')) {
    throw new Error(`The deprecated model stayed selected: ${String(text)}`)
  }
}

async function persistedSelection(context) {
  const { driver } = context

  await openApp(context)

  // Seed the draft before the next document boots, so a live store cannot flush over it.
  const source = `localStorage.setItem(${JSON.stringify(STORAGE_KEYS.imageDraft)}, ${JSON.stringify(JSON.stringify(DEPRECATED_DRAFT))})`
  const script = await driver.send('Page.addScriptToEvaluateOnNewDocument', { source })

  try {
    await driver.reload()
  } finally {
    await driver
      .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier })
      .catch(() => null)
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    WAIT_MS,
    'the app after reload',
  )
  await gotoTab(driver, 'Image')
  await waitForSuccessorChip(driver, 'the successor model chip after rehydrate')
}

async function waitForSwapToast(driver) {
  await driver.waitFor(
    `(() => {
      const toast = [...document.querySelectorAll('[data-sonner-toast]')].find((node) => {
        return node.innerText.includes('the newer version at the same price')
      })
      if (toast === undefined) return false
      return [...toast.querySelectorAll('button')].some((node) => node.innerText.trim() === 'Undo')
    })()`,
    WAIT_MS,
    'the same-price toast with Undo',
  )
}

async function reuseDeprecatedImage(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e deprecated reuse ${String(Date.now())}`, {
    presetId: DEPRECATED_ID,
    resolution: null,
    quality: 'high',
    background: 'transparent',
  })
  const output = record.outputs[0]

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      WAIT_MS,
      'the deprecated image tile',
    )

    await driver.mouseClick(`#history-item-${output.id} [aria-label="More actions"]`)
    await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the more menu')
    await driver.clickText('Reuse prompt')
    await waitForSuccessorChip(driver, 'the successor model chip after reuse')
    await waitForSwapToast(driver)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' })
  }
}

export const widths = [1440]

export const globs = [
  'src/core/presets/**',
  'src/features/history/**',
  'src/features/image-generator/**',
]

export const modelSuccessorCases = [
  {
    name: 'models/persisted-deprecated-selection',
    run: persistedSelection,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'models/reuse-deprecated-image',
    run: reuseDeprecatedImage,
    needsSeed: false,
    fresh: true,
  },
]
