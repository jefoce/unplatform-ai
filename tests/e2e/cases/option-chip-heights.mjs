import { captureDpr2, gotoTab, openApp } from '../lib/dom.mjs'
import { applyMaskEditor, paintMaskStroke } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'

import { deleteRecord, openGuideMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const HEIGHT_TOLERANCE = 1

async function selectModel(context, kind, id) {
  const { driver } = context
  const trigger = `[data-demo-model-trigger="${kind}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(trigger)})`,
    WAIT_MS,
    `${kind} model chip`,
  )
  await driver.click(trigger)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${kind} model picker`,
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')
    if (row === null) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`Could not select model ${id}`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${id} picker to close`,
  )
}

async function measureRow(driver, params) {
  const { rowSelector, referenceSelector } = params

  return driver.evaluate(`(() => {
    const row = document.querySelector(${JSON.stringify(rowSelector)})
    if (row === null) return null
    const nodes = [
      ...[...row.querySelectorAll('button')].filter((node) => {
        return node.closest('[data-demo-image-count]') === null
      }),
      ...[...row.querySelectorAll('[data-demo-image-count]')],
    ].filter((node) => {
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0
    })
    const reference = row.querySelector(${JSON.stringify(referenceSelector)}) ?? nodes[0] ?? null
    const describe = (node) => {
      const rect = node.getBoundingClientRect()
      return {
        label: (node.getAttribute('aria-label') ?? node.innerText ?? '').trim().slice(0, 60),
        height: Math.round(rect.height * 100) / 100,
      }
    }
    return {
      reference: reference === null ? null : describe(reference),
      chips: nodes.map(describe),
    }
  })()`)
}

function assertHeights(params) {
  const { reading, label, minimum } = params

  if (reading === null || reading.reference === null) {
    throw new Error(`${label}: no measured chip row`)
  }

  if (reading.chips.length < minimum) {
    throw new Error(
      `${label}: found ${String(reading.chips.length)} chips, expected ${String(minimum)}`,
    )
  }

  const rows = reading.chips.map((chip) => {
    return `${chip.label}=${String(chip.height)}px`
  })

  for (const chip of reading.chips) {
    if (Math.abs(chip.height - reading.reference.height) > HEIGHT_TOLERANCE) {
      throw new Error(
        `${label}: ${chip.label} is ${String(chip.height)}px tall, reference ${reading.reference.label} is ${String(reading.reference.height)}px (${rows.join(', ')})`,
      )
    }
  }

  console.log(`# ${label} ${rows.join(', ')}`)
}

async function videoChipHeights(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await selectModel(context, 'video', 'flux-3-1-video')
  await driver.waitFor(
    `window.__e2e.exists('[data-settings-row] button[aria-label^="Quality:"]')`,
    WAIT_MS,
    'the video quality chip',
  )

  const reading = await measureRow(driver, {
    rowSelector: '[data-settings-row]',
    referenceSelector: 'button[aria-label^="Duration "]',
  })

  assertHeights({ reading, label: `video panel ${String(width)}`, minimum: 4 })
  await captureDpr2({
    driver,
    width,
    height,
    name: `option-chip-heights-video-${String(width)}`,
  })
}

async function imageChipHeights(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e option chip heights ${String(width)}`)

  context.recordId = record.id

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await selectModel(context, 'image', 'gpt-image-2.6-flare')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-controls] button[aria-label^="Quality:"]')`,
      WAIT_MS,
      'the image quality chip',
    )

    const barReading = await measureRow(driver, {
      rowSelector: '[data-image-controls]',
      referenceSelector: '[data-model-chip]',
    })

    assertHeights({ reading: barReading, label: `image bar ${String(width)}`, minimum: 5 })
    await captureDpr2({
      driver,
      width,
      height,
      name: `option-chip-heights-image-${String(width)}`,
    })

    await openGuideMaskOnGeneration(context, `e2e option chip heights mask ${String(width)}`)
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-blending] button')`,
      WAIT_MS,
      'the Blending chip',
    )

    const maskReading = await measureRow(driver, {
      rowSelector: '[data-image-controls]',
      referenceSelector: '[data-model-chip]',
    })

    assertHeights({
      reading: maskReading,
      label: `image bar with mask ${String(width)}`,
      minimum: 5,
    })
    await captureDpr2({
      driver,
      width,
      height,
      name: `option-chip-heights-image-mask-${String(width)}`,
    })
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/options/**',
  'src/features/image-generator/**',
  'src/features/shared/QualityOptionPopover.tsx',
  'src/features/generator/model/ModelPickerTrigger.tsx',
  'src/ui/OptionPopover.tsx',
]

export const optionChipHeightCases = [
  {
    name: 'options/chip-heights-video',
    run: videoChipHeights,
  },
  {
    name: 'options/chip-heights-image',
    run: imageChipHeights,
  },
]
