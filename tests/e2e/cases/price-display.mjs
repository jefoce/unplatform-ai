import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  assertTooltipAboveButton,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  selectOption,
  setPrompt,
  waitForToastsToClear,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  paintMaskStroke,
} from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const TOOL_WAIT_MS = 60_000
const POLL_MS = 250

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: Math.round(context.width / 2),
    y: Math.round(context.height / 2),
  })
  await driver.evaluate(
    `document.activeElement instanceof HTMLElement && document.activeElement.blur()`,
  )
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    WAIT_MS,
    `the tooltip to hide before ${name}`,
  )
  await waitForToastsToClear(driver)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)
  await driver.setViewport(context.width, context.height, 1)
}

function parseUsd(text) {
  const match = text.match(/\$([0-9]+(?:\.[0-9]+)?)/u)
  if (match === null) return null
  return Number(match[1])
}

async function assertTriggerDiscount(params) {
  const { driver, selector, label } = params
  const text = await driver.evaluate(
    `document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`,
  )

  if (!text.includes('40% off')) {
    throw new Error(`${label}: model trigger missing 40% off chip, read ${JSON.stringify(text)}`)
  }
}

async function assertNoTriggerDiscount(params) {
  const { driver, selector, label } = params
  const text = await driver.evaluate(
    `document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`,
  )

  if (text.includes('% off')) {
    throw new Error(`${label}: model trigger kept a discount chip, read ${JSON.stringify(text)}`)
  }
}

async function assertStrikeMatchesChip(driver, label) {
  const read = await driver.evaluate(`(() => {
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    if (action === undefined) return null
    return {
      final: [...action.querySelectorAll('[data-price-final]')].map((node) => node.textContent.trim()),
      list: [...action.querySelectorAll('[data-price-list]')].map((node) => node.textContent.trim()),
    }
  })()`)

  if (read === null || read.final.length !== 1 || read.list.length !== 1) {
    throw new Error(`${label}: expected one final and one struck price ${JSON.stringify(read)}`)
  }

  const final = parseUsd(read.final[0])
  const list = parseUsd(read.list[0])

  if (final === null || list === null || list <= 0) {
    throw new Error(`${label}: cannot parse final/list ${JSON.stringify(read)}`)
  }

  const pct = Math.round((1 - final / list) * 100)

  if (Math.abs(pct - 40) > 1) {
    throw new Error(`${label}: struck prices yield ${String(pct)}% off ${JSON.stringify(read)}`)
  }
}

/**
 * Generate writes one uppercase line. The struck list price keeps the label
 * size, the final price takes the label colour, and no estimate mark is shown.
 */
async function assertGeneratePrice(params) {
  const { driver, label, expected, expectList = false, expectEstimate = false } = params

  await driver.waitFor(
    `[...document.querySelectorAll('[data-landmark="generate-action"]')].some((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null &&
        node.querySelector('[data-price-final]') !== null
    })`,
    WAIT_MS,
    `${label} Generate price`,
  )

  const read = await driver.evaluate(`(() => {
    const action = [...document.querySelectorAll('[data-landmark="generate-action"]')].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
    if (action === undefined) return null
    const rect = (node) => {
      const box = node.getBoundingClientRect()
      return { top: box.top, bottom: box.bottom, left: box.left, height: box.height }
    }
    const block = action.querySelector('[data-price-block]')
    const label = action.querySelector('[data-action-label]')
    const final = action.querySelector('[data-price-final]')
    const list = action.querySelector('[data-price-list]')
    const styleOf = (node) => {
      return node === null ? null : getComputedStyle(node)
    }
    return {
      text: action.innerText.trim(),
      isDisabled: action.querySelector('button')?.disabled === true,
      list: [...action.querySelectorAll('[data-price-list]')].map((node) => node.textContent.trim()),
      final: [...action.querySelectorAll('[data-price-final]')].map((node) => node.textContent.trim()),
      block: block === null ? null : rect(block),
      label: label === null ? null : rect(label),
      finalRect: final === null ? null : rect(final),
      listRect: list === null ? null : rect(list),
      labelColor: styleOf(label)?.color ?? null,
      finalColor: styleOf(final)?.color ?? null,
      listColor: styleOf(list)?.color ?? null,
      labelSize: styleOf(label)?.fontSize ?? null,
      finalSize: styleOf(final)?.fontSize ?? null,
      listSize: styleOf(list)?.fontSize ?? null,
      labelTransform: styleOf(label)?.textTransform ?? null,
    }
  })()`)

  if (read === null) {
    throw new Error(`${label}: the Generate action is missing`)
  }

  if (read.block === null || read.label === null) {
    throw new Error(`${label}: the Generate price block is missing ${JSON.stringify(read)}`)
  }

  if (read.labelTransform !== 'uppercase') {
    throw new Error(`${label}: the Generate label is not uppercase ${JSON.stringify(read)}`)
  }

  if (read.labelSize === null || read.finalSize !== read.labelSize) {
    throw new Error(`${label}: the final price size differs ${JSON.stringify(read)}`)
  }

  if (read.listSize !== null && read.listSize !== read.labelSize) {
    throw new Error(`${label}: the struck price size differs ${JSON.stringify(read)}`)
  }

  if (read.isDisabled) {
    if (read.labelColor === null || read.finalColor !== read.labelColor) {
      throw new Error(`${label}: the disabled final price colour differs ${JSON.stringify(read)}`)
    }

    if (read.listColor !== null && read.listColor !== read.labelColor) {
      throw new Error(`${label}: the disabled list price colour differs ${JSON.stringify(read)}`)
    }
  }

  const blockCenter = (read.block.top + read.block.bottom) / 2
  const labelCenter = (read.label.top + read.label.bottom) / 2

  if (Math.abs(blockCenter - labelCenter) > 1) {
    throw new Error(`${label}: the price line is off centre ${JSON.stringify(read)}`)
  }

  if (read.block.height > read.label.height + 1) {
    throw new Error(`${label}: the price line wrapped ${JSON.stringify(read)}`)
  }

  if (read.listRect !== null && read.finalRect !== null) {
    const listCenter = (read.listRect.top + read.listRect.bottom) / 2
    const finalCenter = (read.finalRect.top + read.finalRect.bottom) / 2

    if (Math.abs(listCenter - finalCenter) > 1) {
      throw new Error(`${label}: the struck price is not on the final line ${JSON.stringify(read)}`)
    }

    if (read.listRect.left >= read.finalRect.left) {
      throw new Error(`${label}: the struck price is not before the final ${JSON.stringify(read)}`)
    }
  }

  if (read.final.length !== 1) {
    throw new Error(`${label}: Generate needs one final price ${JSON.stringify(read)}`)
  }

  if (read.list.length > 1) {
    throw new Error(`${label}: Generate kept several struck prices ${JSON.stringify(read)}`)
  }

  if (expectList && read.list.length !== 1) {
    throw new Error(`${label}: Generate is missing the struck list price ${JSON.stringify(read)}`)
  }

  if (!expectList && read.list.length !== 0) {
    throw new Error(
      `${label}: Generate kept a struck price without a discount ${JSON.stringify(read)}`,
    )
  }

  if (!expectEstimate && read.text.includes('≈')) {
    throw new Error(`${label}: Generate kept an estimate mark ${JSON.stringify(read)}`)
  }

  if (expectEstimate && !read.text.includes('≈')) {
    throw new Error(`${label}: Generate is missing the estimate mark ${JSON.stringify(read)}`)
  }

  if (expected !== undefined && !read.final[0].includes(expected)) {
    throw new Error(`${label}: Generate read ${read.final[0]} not ${expected}`)
  }
}

async function selectImageModel(driver, name) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes(${JSON.stringify(name)}))`,
    WAIT_MS,
    `the ${name} model row`,
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes(${JSON.stringify(name)}))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error(`No ${name} model row`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function selectFlux31(driver) {
  await selectImageModel(driver, 'FLUX 3.1 Image')
}

async function selectSunburst(driver) {
  await selectImageModel(driver, 'Sunburst')
}

async function sunburstLowPriceCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectSunburst(driver)
  await selectOption(driver, 'Quality', 'Low')
  await selectOption(driver, 'Aspect', '1:1')

  await driver.waitFor(
    `(/\\$0\\.025(?!\\d)/).test(document.querySelector('[data-image-prompt-bar]')?.innerText ?? '')`,
    WAIT_MS,
    'the Sunburst Low 1:1 estimate at three decimals',
  )

  const text = await driver.evaluate(`document.querySelector('[data-image-prompt-bar]').innerText`)

  if (text.includes('$0.02472') || text.includes('$0.0257')) {
    throw new Error(`The Sunburst estimate kept more than three decimals: ${text}`)
  }

  await assertGeneratePrice({ driver, label: 'Sunburst bar', expected: '$0.025' })
  await captureDpr2(context, driver, 'price-sunburst-low-1-1')
}

async function flux31LowPriceCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectFlux31(driver)
  await selectOption(driver, 'Quality', 'Low')
  await selectOption(driver, 'Resolution', '1K')

  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar]')?.innerText.includes('$0.011') === true`,
    WAIT_MS,
    'the FLUX 3.1 Low 1K price on the image prompt bar',
  )

  const text = await driver.evaluate(`document.querySelector('[data-image-prompt-bar]').innerText`)

  if (text.includes('$0.01125')) {
    throw new Error(`The FLUX 3.1 price kept raw rate digits: ${text}`)
  }

  await assertGeneratePrice({ driver, label: 'FLUX 3.1 low 1K bar', expected: '$0.011' })
  await captureDpr2(context, driver, 'price-flux-31-low-1k')
}

async function videoPanelGenerateCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await assertGeneratePrice({ driver, label: 'video panel', expectList: true })
  await assertTriggerDiscount({
    driver,
    selector: '[data-generator-panel] [data-model-chip]',
    label: 'video panel',
  })
  await assertStrikeMatchesChip(driver, 'video panel')
  await captureDpr2(context, driver, 'price-video-panel-discounted')
}

async function videoPanelNoDiscountCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await assertGeneratePrice({ driver, label: 'video panel no discount' })
  await assertNoTriggerDiscount({
    driver,
    selector: '[data-generator-panel] [data-model-chip]',
    label: 'video panel no discount',
  })
  await captureDpr2(context, driver, 'price-video-panel-no-discount')
}

/**
 * Seeds a finished FLUX 3.1 mask run whose signature matches a mask without
 * extra references at 1K.
 */
async function seedLearnedMaskRecord(server) {
  const id = randomUUID()
  const now = new Date().toISOString()
  const record = {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: {
      id: 'flux-3-1-image',
      title: 'FLUX 3.1 Image',
      slug: 'black-forest-labs/flux-3-1-image',
    },
    input: {
      presetId: 'flux-3-1-image',
      prompt: 'seeded mask run',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
      maskPrimaryImageId: randomUUID(),
      maskRefIds: [],
    },
    outputs: [],
    seedUsed: null,
    cost: {
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.01,
      actualUsd: 0.015,
      priceSource: 'fallback',
      billed: true,
      pricingVersion: 1,
    },
  }
  const dir = path.join(server.storageRoot, 'images')

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(record))
  // The index caches the directory mtime, which coarse filesystems update once a second.
  await server.restart()
}

/**
 * Seeds a finished token-priced run for Nano Banana 3 with a far actual cost.
 * Unstamped token records stay valid for learned pricing.
 */
async function seedLearnedTokenRecord(server) {
  const id = randomUUID()
  const now = new Date().toISOString()
  const record = {
    id,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: {
      id: 'gemini-nano-banana-3',
      title: 'Nano Banana 3',
      slug: 'google/gemini-nano-banana-3',
    },
    input: {
      presetId: 'gemini-nano-banana-3',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [],
    seedUsed: null,
    cost: {
      currency: 'USD',
      unit: 'token',
      estimatedUsd: 0.01,
      actualUsd: 0.123,
      priceSource: 'live',
      billed: true,
      pricingVersion: 1,
    },
  }
  const dir = path.join(server.storageRoot, 'images')

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, `${id}.json`), JSON.stringify(record))
  await server.restart()
}

async function fluxMaskLivePriceCase(context) {
  const { server, driver } = context

  await seedImage(server, `e2e mask source ${String(Date.now())}`)
  await seedLearnedMaskRecord(server)
  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectFlux31(driver)
  await setPrompt(driver, 'replace the painted area')

  await openMaskPicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    WAIT_MS,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask reference card',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists('[data-mask-editor]')`, WAIT_MS, 'the mask editor')
  await paintMaskStroke(driver)
  await applyMaskEditor(driver)
  await fillMaskAreaText(driver, 'replace with a lamp')

  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar]')?.innerText.includes('$0.023') === true`,
    WAIT_MS,
    'the live-line mask price',
  )
  await assertGeneratePrice({
    driver,
    label: 'FLUX 3.1 mask bar',
    expected: '$0.023',
  })
  const barText = await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar]')?.innerText ?? ''`,
  )

  if (barText.includes('$0.015') || barText.includes('Based on your last run')) {
    throw new Error(`FLUX 3.1 mask bar kept the old learned price: ${JSON.stringify(barText)}`)
  }

  await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar] [data-model-chip]')?.focus()`,
  )
  const tooltipTexts = await driver.evaluate(`new Promise((resolve) => {
    setTimeout(() => {
      resolve(window.__e2e.all('[role="tooltip"]').map((node) => node.innerText))
    }, 300)
  })`)
  const learnedTooltip = tooltipTexts.some((text) => {
    return text.includes('Based on your last run')
  })

  if (learnedTooltip) {
    throw new Error(`FLUX 3.1 mask bar kept the learned tooltip: ${JSON.stringify(tooltipTexts)}`)
  }

  await captureDpr2(context, driver, 'flux-mask-live-price')
}

async function tokenLearnedPriceCase(context) {
  const { server, driver, width } = context

  await seedLearnedTokenRecord(server)
  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectImageModel(driver, 'Nano Banana 3')
  await setPrompt(driver, 'a cat')
  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar]')?.innerText.includes('$0.123') === true`,
    WAIT_MS,
    'the learned token price',
  )
  await assertGeneratePrice({
    driver,
    label: 'token model bar',
    expected: '$0.123',
    expectEstimate: true,
  })
  await captureDpr2(context, driver, 'token-learned-price')
  await driver.evaluate(
    `document.querySelector('[data-image-prompt-bar] [data-model-chip]')?.focus()`,
  )
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.innerText.includes('Based on your last run'))`,
    WAIT_MS,
    'the learned token model card tooltip',
  )
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    WAIT_MS,
    'the learned token model card tooltip to close',
  )
  const learnedFit = await assertTooltipAboveButton({
    driver,
    selector: '[data-image-prompt-bar] [data-landmark="generate-action"] button',
    label: `token model bar Generate ${String(width)}`,
    text: 'Based on your last run',
  })
  console.log(
    `# token learned price tooltip ${String(width)} ${JSON.stringify(learnedFit)} ${await driver.captureScreenshot(`token-learned-generate-tooltip-${String(width)}`)}`,
  )
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/pricing/**',
  'src/features/image-generator/**',
  'src/features/generator/generate/**',
  'src/features/generator/panel/**',
]

async function waitTool(server, id) {
  const deadline = Date.now() + TOOL_WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run ${id} ended ${record.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function localUpscaleCardCase(context) {
  const { server, driver } = context
  const record = await seedImage(server, `e2e local upscale ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  const warm = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'remove_background',
      engine: 'builtin',
      source,
      fromVersionId: null,
      inputs: { edge: 'soft' },
      origin: { kind: 'tool', tool: 'remove_background', options: {} },
      destination: 'version',
    }),
  })

  await waitTool(server, warm.id)

  const before = await server.api(`/api/edits/${record.id}`)
  const parent = before.versions[before.versions.length - 1]
  const run = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'upscale',
      engine: 'builtin',
      source,
      fromVersionId: parent.id,
      inputs: { scale: 2 },
      origin: { kind: 'tool', tool: 'upscale', options: {} },
      destination: 'new-item',
    }),
  })

  const finished = await waitTool(server, run.id)
  const saved = await server.api(`/api/images/${finished.savedAs}`)
  const outputId = saved.outputs[0]?.id

  if (typeof outputId !== 'string') {
    throw new Error('The local upscale saved no output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the saved upscale tile',
  )

  const opened = await driver.evaluate(`(() => {
    const row = document.querySelector('#history-item-${outputId}')
    const button = row?.querySelector('[role="button"][aria-label="Open image details"]')
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The saved upscale tile has no open details control')
  }

  const cardPanel = `document.querySelector('[role="dialog"] [data-details-panel]')`

  await driver.waitFor(
    `${cardPanel}?.innerText.includes('Free') === true`,
    WAIT_MS,
    'the local upscale card to show Free',
  )

  const text = await driver.evaluate(`${cardPanel}.innerText`)

  if (text.includes('Unknown') || text.includes('$0.00')) {
    throw new Error(`The local upscale card read ${text}`)
  }
}

async function imageDiscountedGenerateCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await assertGeneratePrice({ driver, label: 'Image bar', expectList: true })
  await assertTriggerDiscount({
    driver,
    selector: '[data-image-prompt-bar] [data-model-chip]',
    label: 'Image bar',
  })
  await assertStrikeMatchesChip(driver, 'Image bar')
  await captureDpr2(context, driver, 'price-image-discounted-generate')
  await captureDpr2(context, driver, 'model-price-discounted-generate')
}

async function imageBarNoDiscountCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await assertGeneratePrice({ driver, label: 'Image bar no discount' })
  await assertNoTriggerDiscount({
    driver,
    selector: '[data-image-prompt-bar] [data-model-chip]',
    label: 'Image bar no discount',
  })
  await captureDpr2(context, driver, 'price-image-no-discount')
}

export const priceDisplayCases = [
  {
    name: 'pricing/flux-31-low-1k-price',
    run: flux31LowPriceCase,
    needsSeed: false,
  },
  {
    name: 'pricing/sunburst-low-1-1-price',
    run: sunburstLowPriceCase,
    needsSeed: false,
  },
  {
    name: 'pricing/local-upscale-card',
    run: localUpscaleCardCase,
    needsSeed: false,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
  {
    name: 'pricing/image-discounted-generate',
    run: imageDiscountedGenerateCase,
    needsSeed: false,
    serverEnv: { E2E_PRICE_DISCOUNT: '0.4' },
  },
  {
    name: 'pricing/image-bar-no-discount',
    run: imageBarNoDiscountCase,
    needsSeed: false,
  },
  {
    name: 'pricing/video-panel-generate',
    run: videoPanelGenerateCase,
    needsSeed: false,
    serverEnv: { E2E_PRICE_DISCOUNT: '0.4' },
  },
  {
    name: 'pricing/video-panel-no-discount',
    run: videoPanelNoDiscountCase,
    needsSeed: false,
  },
  {
    name: 'pricing/flux-mask-live-price',
    run: fluxMaskLivePriceCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'pricing/token-learned-price',
    run: tokenLearnedPriceCase,
    needsSeed: false,
    fresh: true,
  },
]
