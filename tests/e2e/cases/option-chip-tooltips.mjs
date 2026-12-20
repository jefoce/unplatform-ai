import { captureDpr2, gotoTab, openApp } from '../lib/dom.mjs'
import { applyMaskEditor, paintMaskStroke } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'

import { deleteRecord, openGuideMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const TOOLTIP_MS = 5_000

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

async function readAriaLabel(driver, selector) {
  const label = await driver.evaluate(
    `document.querySelector(${JSON.stringify(selector)})?.getAttribute('aria-label') ?? null`,
  )

  if (label === null) {
    throw new Error(`No control at ${selector}`)
  }

  return label
}

async function closeTooltip(driver) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    TOOLTIP_MS,
    'the tooltip to close',
  )
}

async function assertTooltip(driver, params) {
  const { selector, expected, label } = params

  await driver.hover(selector)
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.includes(${JSON.stringify(expected)}))`,
    TOOLTIP_MS,
    `${label}: tooltip ${JSON.stringify(expected)}`,
  )
}

async function videoChipTooltips(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await selectModel(context, 'video', 'flux-3-1-video')
  await driver.waitFor(
    `window.__e2e.exists('[data-settings-row] button[aria-label^="Quality:"]')`,
    WAIT_MS,
    'the video quality chip',
  )

  const durationSelector = '[data-settings-row] button[aria-label^="Duration "]'
  const durationAria = await readAriaLabel(driver, durationSelector)
  await assertTooltip(driver, {
    selector: durationSelector,
    expected: `Duration: ${durationAria.replace(/^Duration\s+/u, '')}`,
    label: `video ${String(width)} duration`,
  })
  await closeTooltip(driver)

  const aspectSelector = '[data-settings-row] button[aria-label^="Aspect ratio "]'
  const aspectAria = await readAriaLabel(driver, aspectSelector)
  await assertTooltip(driver, {
    selector: aspectSelector,
    expected: `Aspect: ${aspectAria.replace(/^Aspect ratio\s+/u, '')}`,
    label: `video ${String(width)} aspect`,
  })
  await closeTooltip(driver)

  const resolutionSelector = '[data-settings-row] button[aria-label^="Resolution "]'
  const resolutionAria = await readAriaLabel(driver, resolutionSelector)
  await assertTooltip(driver, {
    selector: resolutionSelector,
    expected: `Resolution: ${resolutionAria.replace(/^Resolution\s+/u, '')}`,
    label: `video ${String(width)} resolution`,
  })
  await closeTooltip(driver)

  const qualitySelector = '[data-settings-row] button[aria-label^="Quality:"]'
  const qualityAria = await readAriaLabel(driver, qualitySelector)
  await assertTooltip(driver, {
    selector: qualitySelector,
    expected: qualityAria,
    label: `video ${String(width)} quality`,
  })
  await captureDpr2({
    driver,
    width,
    height,
    name: `option-chip-tooltip-video-${String(width)}`,
  })
  await closeTooltip(driver)
}

async function imageChipTooltips(context) {
  const { driver, server, width, height } = context
  const record = await seedImage(server, `e2e option chip tooltips ${String(width)}`)

  context.recordId = record.id

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-controls] button[aria-label^="Aspect:"]')`,
      WAIT_MS,
      'the image aspect chip',
    )

    const aspectSelector = '[data-image-controls] button[aria-label^="Aspect:"]'
    await assertTooltip(driver, {
      selector: aspectSelector,
      expected: await readAriaLabel(driver, aspectSelector),
      label: `image ${String(width)} aspect`,
    })
    await closeTooltip(driver)

    const resolutionSelector = '[data-image-controls] button[aria-label^="Resolution:"]'
    await assertTooltip(driver, {
      selector: resolutionSelector,
      expected: await readAriaLabel(driver, resolutionSelector),
      label: `image ${String(width)} resolution`,
    })
    await closeTooltip(driver)

    const countSelector = '[data-demo-image-count]'
    const count = await driver.evaluate(
      `document.querySelector(${JSON.stringify(countSelector)})?.dataset.demoImageCount ?? null`,
    )

    if (count === null) {
      throw new Error(`image ${String(width)} count: no stepper`)
    }

    await assertTooltip(driver, {
      selector: countSelector,
      expected: `Count: ${count}`,
      label: `image ${String(width)} count`,
    })
    await closeTooltip(driver)

    await selectModel(context, 'image', 'gpt-image-2.6-flare')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-controls] button[aria-label^="Quality:"]')`,
      WAIT_MS,
      'the image quality chip',
    )

    const qualitySelector = '[data-image-controls] button[aria-label^="Quality:"]'
    await assertTooltip(driver, {
      selector: qualitySelector,
      expected: await readAriaLabel(driver, qualitySelector),
      label: `image ${String(width)} quality`,
    })
    await captureDpr2({
      driver,
      width,
      height,
      name: `option-chip-tooltip-image-${String(width)}`,
    })
    await closeTooltip(driver)

    const backgroundSelector = '[data-image-controls] button[aria-label^="Background:"]'
    await assertTooltip(driver, {
      selector: backgroundSelector,
      expected: await readAriaLabel(driver, backgroundSelector),
      label: `image ${String(width)} background`,
    })
    await closeTooltip(driver)

    await openGuideMaskOnGeneration(context, `e2e option chip tooltips mask ${String(width)}`)
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-blending] button')`,
      WAIT_MS,
      'the Blending chip',
    )

    const blendingSelector = '[data-mask-blending] button'
    await assertTooltip(driver, {
      selector: blendingSelector,
      expected: 'Blending: Natural',
      label: `image ${String(width)} blending`,
    })
    await closeTooltip(driver)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/options/**',
  'src/features/image-generator/**',
  'src/features/shared/QualityOptionPopover.tsx',
  'src/ui/OptionPopover.tsx',
  'src/ui/Tooltip.tsx',
]

export const optionChipTooltipCases = [
  {
    name: 'options/chip-tooltips-video',
    run: videoChipTooltips,
  },
  {
    name: 'options/chip-tooltips-image',
    run: imageChipTooltips,
  },
]
