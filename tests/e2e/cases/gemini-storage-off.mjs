import {
  captureDpr2,
  clickGenerate,
  gotoTab,
  openApp,
  replacePrompt,
  setPrompt,
  setView,
  waitBodyText,
  waitForToastsToClear,
} from '../lib/dom.mjs'
import { seedStorageOffVideo } from '../lib/server.mjs'

const STORAGE_OFF_RAW =
  'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin'
const STORAGE_OFF_TITLE = 'Google rejected the request (project storage is off)'
const PROVIDER_FAILING_TEXT = 'Failing at the provider right now'
const MODEL_ID = 'gemini-omni-1.2-flash'
const WAIT_MS = 20_000

async function clickDetails(driver, recordId) {
  const clicked = await driver.evaluate(`(() => {
    const tile = document.querySelector('#history-item-${recordId}')
    if (tile === null) return false
    const button = [...tile.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === 'Details'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Details button on the failed Gemini card')
  }
}

async function geminiStorageOffError(context) {
  const { driver, server, width, height } = context
  const record = await seedStorageOffVideo(server, `e2e omni storage off ${String(Date.now())}`)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await waitBodyText(driver, STORAGE_OFF_TITLE)
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${record.id}')`,
    WAIT_MS,
    'the failed Gemini card',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `gemini-storage-off-card-${String(width)}`,
  })
  await clickDetails(driver, record.id)
  await driver.waitFor(
    `[...document.querySelectorAll('pre')].some((node) => node.textContent.includes(${JSON.stringify(STORAGE_OFF_RAW)}))`,
    WAIT_MS,
    'the raw storage-off text under Details',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `gemini-storage-off-details-${String(width)}`,
  })
  await driver.pressKey('Escape')
}

async function selectVideoModel(driver, modelId) {
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the video model picker',
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(modelId)}]') !== null`,
    WAIT_MS,
    `${modelId} model row`,
  )
  await driver.click(`[data-model-menu] [data-demo-model=${JSON.stringify(modelId)}]`)
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${modelId} picker to close`,
  )
}

async function geminiProviderFailingWarning(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await selectVideoModel(driver, 'gemini-omni-1.2-flash')
  await setPrompt(driver, `[fail] [storage-off] e2e omni warning one ${String(Date.now())}`)
  await clickGenerate(driver)
  await waitBodyText(driver, STORAGE_OFF_TITLE, 60_000)
  await replacePrompt(driver, `[fail] [storage-off] e2e omni warning two ${String(Date.now())}`)
  await clickGenerate(driver)
  await waitBodyText(driver, PROVIDER_FAILING_TEXT, 60_000)
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[data-landmark="generate-action"] button')[0]
      return button !== undefined && !button.disabled
    })()`,
    WAIT_MS,
    'the enabled Generate button while the model is failing',
  )
  await waitForToastsToClear(driver)
  const cardWarningSelector = `[data-demo-model-trigger="video"] [data-provider-failing]`
  const cardWarningText = await driver.evaluate(
    `document.querySelector(${JSON.stringify(cardWarningSelector)})?.textContent.trim() ?? ''`,
  )

  if (cardWarningText !== PROVIDER_FAILING_TEXT) {
    throw new Error(
      `No provider-failing warning on the model card: ${JSON.stringify(cardWarningText)}`,
    )
  }

  await driver.hover(cardWarningSelector)
  await driver.waitFor(
    `[...document.querySelectorAll('[role="tooltip"]')].some((node) => node.textContent.trim() === ${JSON.stringify(STORAGE_OFF_TITLE)})`,
    WAIT_MS,
    'the last failure reason on the model card tooltip',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `provider-failing-card-${String(width)}`,
  })
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    WAIT_MS,
    'the model card tooltip to close',
  )
  await driver.click('[data-demo-model-trigger="video"]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the video model picker',
  )
  const rowSelector = `[data-model-menu] [data-demo-model=${JSON.stringify(MODEL_ID)}]`
  await driver.evaluate(`(() => {
    document.querySelector(${JSON.stringify(rowSelector)})?.scrollIntoView({ block: 'center' })
  })()`)
  await driver.waitFor(
    `(() => {
      const row = document.querySelector(${JSON.stringify(rowSelector)})
      const warning = row?.querySelector('[data-provider-failing]')
      return warning != null && warning.textContent.trim() === ${JSON.stringify(PROVIDER_FAILING_TEXT)}
    })()`,
    WAIT_MS,
    'the provider-failing warning on the model row',
  )
  const rowState = await driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(rowSelector)})
    const warning = row?.querySelector('[data-provider-failing]')
    return {
      disabled: row?.disabled ?? true,
      tabIndex: warning?.tabIndex ?? -1,
      label: warning?.getAttribute('aria-label') ?? '',
    }
  })()`)

  if (rowState.disabled) {
    throw new Error('The provider-failing model row is disabled')
  }

  if (rowState.tabIndex !== 0 || !rowState.label.includes(STORAGE_OFF_TITLE)) {
    throw new Error(
      `The provider-failing warning is not focusable with its reason: ${JSON.stringify(rowState)}`,
    )
  }

  await driver.hover(
    `[data-model-menu] [data-demo-model=${JSON.stringify(MODEL_ID)}] [data-provider-failing]`,
  )
  await driver.waitFor(
    `(() => {
      const tips = window.__e2e.all('[role="tooltip"]')
      if (tips.length !== 1) return false
      const tip = tips[0]
      if (tip.textContent.trim() !== ${JSON.stringify(STORAGE_OFF_TITLE)}) return false
      const menu = document.querySelector('[data-model-menu]')
      if (menu === null) return false
      const tipBox = tip.getBoundingClientRect()
      const menuBox = menu.getBoundingClientRect()
      return tipBox.width > 0 && tipBox.left >= menuBox.left && tipBox.left <= menuBox.right
    })()`,
    WAIT_MS,
    'the last failure reason on the model row tooltip over the model picker',
  )
  const pickerTooltip = await driver.evaluate(`(() => {
    const tooltip = document.querySelector('[role="tooltip"]')
    const menu = document.querySelector('[data-model-menu]')
    if (tooltip === null || menu === null) return null
    const tooltipBox = tooltip.getBoundingClientRect()
    const menuBox = menu.getBoundingClientRect()
    return {
      count: window.__e2e.all('[role="tooltip"]').length,
      left: tooltipBox.left,
      menuLeft: menuBox.left,
      menuRight: menuBox.right,
    }
  })()`)

  if (pickerTooltip === null) {
    throw new Error('No model row tooltip or model picker menu')
  }

  if (
    pickerTooltip.count !== 1 ||
    pickerTooltip.left < pickerTooltip.menuLeft ||
    pickerTooltip.left > pickerTooltip.menuRight
  ) {
    throw new Error(
      `The model row tooltip is not over the model picker menu: ${JSON.stringify(pickerTooltip)}`,
    )
  }

  await captureDpr2({
    driver,
    width,
    height,
    name: `provider-failing-picker-${String(width)}`,
  })
  await driver.pressKey('Escape')
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/presets/video/gemini/**',
  'src/core/provider-errors/**',
  'src/features/shared/ErrorDetailsPopover.tsx',
  'src/features/history/status/**',
  'src/features/generator/model/ModelPickerTrigger.tsx',
  'src/features/generator/model/ProviderFailingWarning.tsx',
  'src/features/generator/model/provider-failing-store.ts',
  'src/features/generator/generate/use-generate.ts',
  'src/server/providers/mock/**',
]

export const geminiStorageOffCases = [
  {
    name: 'gemini/storage-off-error',
    run: geminiStorageOffError,
  },
  {
    name: 'gemini/provider-failing-warning',
    run: geminiProviderFailingWarning,
  },
]
