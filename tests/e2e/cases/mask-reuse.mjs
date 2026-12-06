import { clickGenerate, gotoTab, openApp, pickerTab, replacePrompt, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

import { closeMaskEditor, deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'

async function knownMaskedIds(server) {
  const page = await server.api('/api/images?limit=50')

  return new Set(
    (page.items ?? []).flatMap((entry) => {
      if (entry.status !== 'completed' || entry.input?.maskDoc === undefined) {
        return []
      }

      return [entry.id]
    }),
  )
}

async function waitForMaskedRecord(server, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api('/api/images?limit=50')
    const record = (page.items ?? []).find((entry) => {
      return (
        entry.status === 'completed' &&
        entry.input?.maskDoc !== undefined &&
        !known.has(entry.id) &&
        (entry.outputs ?? []).some((output) => {
          return output.status === 'saved'
        })
      )
    })

    if (record !== undefined) {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error('No completed masked run with a stored mask doc')
}

async function promptContains(driver, text) {
  return driver.evaluate(`(() => {
    const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return (element?.innerText ?? '').includes(${JSON.stringify(text)})
  })()`)
}

/**
 * Replaces the body of the first area line, so the record keeps custom text.
 */
async function setAreaPromptText(driver, text) {
  await driver.waitFor(
    `(() => {
      const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
      const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
      return /Area \\d+ \\(/.test(element?.innerText ?? '')
    })()`,
    WAIT_MS,
    'the mask area line',
  )

  const current = await driver.evaluate(`(() => {
    const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return element?.innerText ?? ''
  })()`)

  const next = current.replace(/(Area \d+ \([^)]*\): )[^\n]*/, `$1${text}`)

  if (next === current) {
    throw new Error(`No mask area line to rewrite: ${JSON.stringify(current)}`)
  }

  await replacePrompt(driver, next)
}

async function maskReuseCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, 'e2e mask reuse')

  try {
    await openMaskOnGeneration(context, 'reuse the masked layers')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile for the layer ref',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the layer reference',
    )

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )
    await setAreaPromptText(driver, 'keep the face')

    const known = await knownMaskedIds(server)
    await clickGenerate(driver)
    const masked = await waitForMaskedRecord(server, known)

    if (masked.input?.maskMode === undefined) {
      throw new Error(`The masked record has no mask mode: ${JSON.stringify(masked.input)}`)
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const tile = `[data-demo-record="${masked.id}"]`
    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the saved masked image tile',
    )
    await driver.click(tile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await driver.clickText('Reuse')

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the mask card after reuse',
    )
    await driver.clickLabel('Close')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the image viewer to close',
    )

    if (!(await promptContains(driver, 'keep the face'))) {
      throw new Error('Reuse dropped the area prompt text')
    }

    const linkedRefs = await driver.evaluate(
      `window.__e2e.all('[data-mask-linked-refs] img').length`,
    )

    if (linkedRefs !== 1) {
      throw new Error(`Reuse restored ${String(linkedRefs)} area refs, wanted 1`)
    }

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after reuse',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      WAIT_MS,
      'the reused layer and its ref',
    )

    const layerCount = await driver.evaluate(`window.__e2e.all('[data-mask-layer-row]').length`)

    if (layerCount !== 1) {
      throw new Error(`Reuse restored ${String(layerCount)} mask layers, wanted 1`)
    }

    await closeMaskEditor(driver)

    console.log(`mask reuse ${String(context.width)}: mask mode, layers, refs and prompt restored`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/image-generator/**',
]

export const maskReuseCases = [
  {
    name: 'mask-reuse/restores-mask-mode',
    run: maskReuseCase,
  },
]
