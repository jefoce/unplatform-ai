import path from 'node:path'

import {
  clickGenerate,
  gotoTab,
  openApp,
  openImagePicker,
  pickerTab,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, openMaskPicker, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { realDragTo } from './mask-mode.mjs'

const WAIT_MS = 30_000
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

async function closePicker(driver) {
  if (await driver.evaluate(`window.__e2e.exists('[aria-label="Close picker"]')`)) {
    await driver.clickLabel('Close picker')
  }
}

async function clickUseTile(driver, index) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[aria-label^="Use "]')[${String(index)}]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No generation tile at index ${String(index)}`)
  }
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

async function regularRefs(driver) {
  return driver.evaluate(`(() => {
    return window.__e2e.all('[data-image-references] [aria-label^="Remove "]').filter((node) => {
      return node.getAttribute('aria-label') !== 'Remove mask'
    }).length
  })()`)
}

async function waitForSplitRecord(server) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await server.api('/api/images?limit=20')
    const record = (page.items ?? []).find((entry) => {
      return (
        entry.status === 'completed' &&
        entry.input?.maskDoc !== undefined &&
        (entry.input?.references ?? []).length === 0 &&
        (entry.input?.maskRefIds ?? []).length === 2
      )
    })

    if (record !== undefined) {
      return record
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 500)
    })
  }

  throw new Error('No masked run with no regular refs and 2 area refs')
}

async function maskRefListsCase(context) {
  const { driver, server } = context
  const seeded = []

  for (let index = 0; index < 3; index += 1) {
    seeded.push(await seedImage(server, `e2e split refs ${String(index)}`))
  }

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft, STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await selectLocalImageModel(driver)
  await setPrompt(driver, 'one regular ref and two area refs')

  await openImagePicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[aria-label^="Use "]').length >= 2`,
    20_000,
    'a generation tile for the regular ref',
  )
  await clickUseTile(driver, 1)
  await driver.waitFor(
    `document.querySelectorAll('[data-image-references] [aria-label^="Remove "]').length === 1`,
    20_000,
    'the regular ref chip',
  )
  await closePicker(driver)

  await openMaskPicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    15_000,
    'a generation tile for the mask primary',
  )
  await clickFirstGeneration(driver)
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-reference-card]')`,
    WAIT_MS,
    'the mask card after the primary pick',
  )
  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists('[data-mask-editor]')`, WAIT_MS, 'the mask editor')

  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 4`,
    15_000,
    'four picker tiles for the primary and the refs',
  )

  await clickMaskTile(driver, 2)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 1`,
    15_000,
    'the first area ref',
  )

  await realDragTo(
    driver,
    '[data-mask-picker] [data-picker-tile]',
    '[data-mask-image-box]',
    0.66,
    0.66,
    { sourceIndex: 3 },
  )
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 2`,
    15_000,
    'the second area ref',
  )

  await driver.clickText('Apply')
  await driver.waitFor(
    `!window.__e2e.exists('[data-mask-editor]')`,
    WAIT_MS,
    'the mask editor to close after apply',
  )

  if ((await regularRefs(driver)) !== 0) {
    throw new Error('The regular ref chip survived the mask mode')
  }

  const linkedRefs = await driver.evaluate(`window.__e2e.all('[data-mask-linked-refs] img').length`)

  if (linkedRefs !== 2) {
    throw new Error(`The mask card shows ${String(linkedRefs)} area refs, wanted 2`)
  }

  const count = await driver.evaluate(
    `document.querySelector('[data-mask-ref-count]')?.innerText ?? ''`,
  )

  if (!/^Refs 2\/\d+$/.test(count.trim())) {
    throw new Error(`The mask ref count is ${JSON.stringify(count)}`)
  }

  await clickGenerate(driver)
  const split = await waitForSplitRecord(server)
  const areaRefIds = Array.from(
    new Set(
      (split.input?.maskDoc?.areas ?? [])
        .map((area) => {
          return area.refId
        })
        .filter((refId) => refId !== null && refId !== undefined),
    ),
  )

  if (JSON.stringify(split.input?.maskRefIds ?? []) !== JSON.stringify(areaRefIds)) {
    throw new Error(
      `The mask refs are out of area order: ${JSON.stringify(split.input?.maskRefIds)}`,
    )
  }

  console.log(`mask ref lists ${String(context.width)}: 0 regular, 2 area, count ${count.trim()}`)

  for (const record of [...seeded, split]) {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/mask/**',
  'src/features/image-generator/**',
  'src/features/generator/references/**',
]

export const maskRefListCases = [
  {
    name: 'mask-refs/mask-clears-regular-refs',
    run: maskRefListsCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
]
