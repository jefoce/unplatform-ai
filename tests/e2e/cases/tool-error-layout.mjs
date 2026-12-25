import fs from 'node:fs/promises'

import {
  assertDetailsPopoverFits,
  gotoTab,
  openApp,
  pickerTab,
  proofPhase,
  setView,
  waitForLabel,
  waitForToastsToClear,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const RAW_TOOL_ERROR = 'upai:job_failed: 12: Value not in list'
const READABLE_TOOL_ERROR =
  'ComfyUI rejected the workflow: SeedVR2VideoUpscaler (node 12) got invalid settings. Update the workflow in ComfyUI.'
const PROOF_PHASE = proofPhase()

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function captureDpr2(context, driver, name) {
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const shot = await driver.captureScreenshot(`${name}-${PROOF_PHASE}-${String(context.width)}`)
  console.log(`# proof ${shot}`)
  await driver.setViewport(context.width, context.height, 1)
}

async function clickDetails(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-error-indicator-row]')
    if (row === null) return false
    const button = [...row.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === 'Details'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  assert(clicked, `The ${label} error indicator has no Details button`)
  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
    WAIT_MS,
    `the raw ${label} error under Details`,
  )
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function uploadFile(server, name) {
  const form = new FormData()
  form.append('file', new Blob([VIDEO], { type: 'video/mp4' }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)}`)
  }

  return (await response.json())[0]
}

async function setMockToolError(server, message) {
  await server.api('/api/dev/custom-mock/tool-error', {
    method: 'POST',
    body: JSON.stringify({ message }),
  })
}

async function waitToolFailed(server, role) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const failed = [...tools].reverse().find((entry) => {
      return entry.role === role && entry.status === 'failed'
    })

    if (failed !== undefined) {
      return failed
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No failed ${role} tool record`)
}

function intersects(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

async function panelCase(context) {
  const { driver, server } = context
  const upload = await uploadFile(server, 'error-panel.mp4')
  const seeded = await seedVideo(server, `error panel ${String(Date.now())}`, {
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    await clickVisible(driver, '[data-generator-panel] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row="smooth_motion"]')`,
      WAIT_MS,
      'the Smooth motion tool row',
    )
    await clickVisible(driver, '[data-tool-picker-row="smooth_motion"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-video-tool-mode]')`,
      WAIT_MS,
      'the video tool panel',
    )
    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Uploads')
    await waitForLabel(driver, upload.originalName, WAIT_MS)
    await driver.clickLabel(upload.originalName)
    await driver.waitFor(
      `document.querySelector('[data-video-tool-mode] [data-generate-footer] [data-landmark="generate-action"]')?.getBoundingClientRect().width > 0`,
      WAIT_MS,
      'the panel Generate button',
    )
    const widthBefore = await driver.evaluate(
      `document.querySelector('[data-video-tool-mode] [data-generate-footer] [data-landmark="generate-action"]')?.getBoundingClientRect().width ?? 0`,
    )

    await clickVisible(driver, '[data-video-tool-mode] [data-tool-bar-primary]')
    await waitToolFailed(server, 'smooth_motion')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-card] [data-error-indicator]')`,
      WAIT_MS,
      'the panel tool card error indicator',
    )

    const layout = await driver.evaluate(`(() => {
      const card = document.querySelector('[data-tool-card]')
      const indicator = card?.querySelector('[data-error-indicator]')
      const button = card?.querySelector('[data-model-chip]')
      const title = button?.querySelector('span.flex.flex-col')?.getBoundingClientRect()
      const chevron = button?.querySelector('svg')?.getBoundingClientRect()
      const footer = document.querySelector('[data-video-tool-mode] [data-generate-footer]')
      const action = footer?.querySelector('[data-landmark="generate-action"]')
      const cardRect = card?.getBoundingClientRect()
      const indicatorRect = indicator?.getBoundingClientRect()
      return {
        indicatorInCard: card !== undefined && indicator !== undefined && card.contains(indicator),
        indicatorInFooter: footer?.querySelector('[data-error-indicator]') !== null,
        card: cardRect === undefined ? null : { left: cardRect.left, top: cardRect.top, right: cardRect.right, bottom: cardRect.bottom },
        indicator: indicatorRect === undefined ? null : { left: indicatorRect.left, top: indicatorRect.top, right: indicatorRect.right, bottom: indicatorRect.bottom },
        title: title === undefined || title === null ? null : { left: title.left, top: title.top, right: title.right, bottom: title.bottom },
        chevron: chevron === undefined || chevron === null ? null : { left: chevron.left, top: chevron.top, right: chevron.right, bottom: chevron.bottom },
        actionWidth: action?.getBoundingClientRect().width ?? 0,
        footerInnerWidth: footer === null || footer === undefined ? 0 : footer.clientWidth - 16,
      }
    })()`)

    assert(layout.indicatorInCard, 'The panel error indicator is not inside the Tool card')
    assert(!layout.indicatorInFooter, 'The panel error indicator sits in the generate footer')
    assert(
      layout.indicator !== null && layout.card !== null,
      'The panel card or indicator has no rect',
    )
    assert(
      layout.indicator.left >= layout.card.left &&
        layout.indicator.right <= layout.card.right &&
        layout.indicator.top >= layout.card.top &&
        layout.indicator.bottom <= layout.card.bottom,
      `The panel indicator leaves the Tool card: ${JSON.stringify(layout)}`,
    )
    assert(
      layout.title !== null && !intersects(layout.title, layout.indicator),
      `The panel indicator covers the Tool card title: ${JSON.stringify(layout)}`,
    )
    assert(
      layout.chevron !== null && !intersects(layout.chevron, layout.indicator),
      `The panel indicator covers the Tool card chevron: ${JSON.stringify(layout)}`,
    )
    assert(
      Math.abs(layout.actionWidth - layout.footerInnerWidth) <= 1,
      `The panel Generate is ${String(layout.actionWidth)} of ${String(layout.footerInnerWidth)}`,
    )
    assert(
      Math.abs(layout.actionWidth - widthBefore) <= 1,
      `The panel Generate width changed from ${String(widthBefore)} to ${String(layout.actionWidth)}`,
    )
    await driver.click('[data-tool-card] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes('E2E tool failure')`,
      WAIT_MS,
      'the panel tool error reason in the indicator popover',
    )
    await captureDpr2(context, driver, 'error-tool-card')
  } finally {
    await server.api(`/api/uploads/${upload.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/generations/${seeded.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function chooseEngine(driver, selector, name) {
  const clicked = await driver.evaluate(`(() => {
    const rows = [...document.querySelectorAll(${JSON.stringify(`${selector} [data-model-option]`)})]
    const row = rows.find((node) => {
      const text = node.innerText ?? ''
      return text.includes(${JSON.stringify(name)}) && node.getAttribute('aria-disabled') !== 'true'
    })
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${name} engine row in ${selector}`)
  }
}

async function barCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `error bar ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await setMockToolError(server, RAW_TOOL_ERROR)
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await clickVisible(driver, '[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
      WAIT_MS,
      'the Upscale tool row',
    )
    await clickVisible(driver, '[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image upscale tool bar',
    )
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-input]')
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await waitForLabel(driver, `Use ${record.preset.title} generation`, WAIT_MS)
    await driver.clickLabel(`Use ${record.preset.title} generation`)

    // The pick reads the version list first, and closing the picker drops a pending pick.
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar] [data-tool-bar-input-title]')`,
      WAIT_MS,
      'the picked tool input',
    )

    await clickVisible(driver, '[data-image-prompt-bar] [aria-label="Tool model"]')
    await driver.waitFor(
      `window.__e2e.exists('[role="radiogroup"][aria-label="Tool model"]')`,
      WAIT_MS,
      'the tool model list',
    )
    await chooseEngine(driver, '[role="radiogroup"][aria-label="Tool model"]', 'SeedVR2 3B')
    await driver.waitFor(
      `!window.__e2e.exists('[role="radiogroup"][aria-label="Tool model"]')`,
      5_000,
      'the tool model list to close',
    )
    await driver.waitFor(
      `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.disabled === false`,
      WAIT_MS,
      'the tool button ready',
    )

    const widthBefore = await driver.evaluate(
      `document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')?.getBoundingClientRect().width ?? 0`,
    )
    await clickVisible(driver, '[data-image-prompt-bar] [data-tool-bar-primary]')
    await waitToolFailed(server, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-controls] [data-error-indicator]')`,
      WAIT_MS,
      'the bar error indicator in the tool chip row',
    )

    const layout = await driver.evaluate(`(() => {
      const controls = document.querySelector('[data-image-controls]')
      const indicator = controls?.querySelector('[data-error-indicator]')
      const generate = document.querySelector('[data-image-prompt-bar] [data-tool-bar-primary]')
      const last = controls?.lastElementChild
      return {
        indicatorInControls: controls !== undefined && indicator !== undefined && controls.contains(indicator),
        indicatorAtEnd: indicator !== undefined && indicator.parentElement === controls && last === indicator,
        width: generate?.getBoundingClientRect().width ?? 0,
        height: generate?.getBoundingClientRect().height ?? 0,
      }
    })()`)

    assert(layout.indicatorInControls, 'The bar indicator is outside the tool chip row')
    assert(layout.indicatorAtEnd, 'The bar indicator is not at the end of the tool chip row')
    assert(
      Math.abs(layout.width - widthBefore) <= 1,
      `The bar Generate width changed from ${String(widthBefore)} to ${String(layout.width)}`,
    )
    await driver.click('[data-image-controls] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(READABLE_TOOL_ERROR)})`,
      WAIT_MS,
      'the readable bar tool error in the indicator popover',
    )
    assert(
      !(await driver.evaluate(
        `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
      )),
      'The raw bar tool error is visible before Details',
    )
    await clickDetails(driver, 'bar tool')
    await assertDetailsPopoverFits({
      driver,
      rawText: RAW_TOOL_ERROR,
      label: 'bar tool Details',
      boundarySelector: '[data-image-prompt-bar]',
    })
    await captureDpr2(context, driver, 'error-header-wrap')
    await captureDpr2(context, driver, 'error-details-position')

    const overlay = await driver.evaluate(`(() => {
      const reason = [...document.querySelectorAll('[data-align].glass-warning')].find((node) => {
        return node.innerText.includes(${JSON.stringify(READABLE_TOOL_ERROR)})
      })
      const row = reason?.querySelector('[data-error-indicator-row]')
      const message = row?.querySelector('p')
      const pre = [...document.querySelectorAll('pre')].find((node) => {
        return node.textContent.trim() === ${JSON.stringify(RAW_TOOL_ERROR)}
      })
      const details = pre?.closest('[data-align]')
      const indicator = document.querySelector('[data-image-controls] [data-error-indicator]')
      const rectOf = (node) => {
        if (node === null || node === undefined) return null
        const rect = node.getBoundingClientRect()
        return {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        }
      }
      return {
        reason: rectOf(reason),
        row: rectOf(row),
        message: rectOf(message),
        details: rectOf(details),
        indicator: rectOf(indicator),
        text: message?.textContent?.trim() ?? '',
        scrollWidth: message?.scrollWidth ?? 0,
        clientWidth: message?.clientWidth ?? 0,
        scrollHeight: message?.scrollHeight ?? 0,
        clientHeight: message?.clientHeight ?? 0,
        isScrollable: pre === null || pre === undefined ? false : getComputedStyle(pre).overflowY === 'auto',
        viewport: { width: window.innerWidth, height: window.innerHeight },
      }
    })()`)

    assert(overlay.reason !== null, 'The bar reason popover is not open')
    assert(overlay.details !== null, 'The bar Details popover is not open')
    assert(overlay.indicator !== null, 'The bar error indicator has no rect')
    assert(overlay.row !== null && overlay.message !== null, 'The bar reason row has no rect')
    assert(
      overlay.text === READABLE_TOOL_ERROR,
      `The bar reason text was ${JSON.stringify(overlay.text)}`,
    )
    assert(
      overlay.scrollWidth <= overlay.clientWidth + 0.5,
      `The bar reason text overflows horizontally ${JSON.stringify(overlay)}`,
    )
    assert(
      overlay.scrollHeight <= overlay.clientHeight + 0.5,
      `The bar reason text is vertically clipped ${JSON.stringify(overlay)}`,
    )
    assert(
      overlay.reason.left >= -0.5 &&
        overlay.reason.top >= -0.5 &&
        overlay.reason.right <= overlay.viewport.width + 0.5 &&
        overlay.reason.bottom <= overlay.viewport.height + 0.5,
      `The bar reason popover leaves the viewport ${JSON.stringify(overlay)}`,
    )
    assert(
      overlay.details.left >= -0.5 &&
        overlay.details.top >= -0.5 &&
        overlay.details.right <= overlay.viewport.width + 0.5 &&
        overlay.details.bottom <= overlay.viewport.height + 0.5,
      `The bar Details popover leaves the viewport ${JSON.stringify(overlay)}`,
    )
    assert(
      !intersects(overlay.details, overlay.row) && !intersects(overlay.details, overlay.message),
      `The bar Details popover covers the error message ${JSON.stringify(overlay)}`,
    )
    assert(
      !intersects(overlay.details, overlay.indicator),
      `The bar Details popover covers the error indicator ${JSON.stringify(overlay)}`,
    )
    assert(
      overlay.isScrollable,
      `The bar Details raw error is not scrollable ${JSON.stringify(overlay)}`,
    )
    await captureDpr2(context, driver, 'error-tool-bar')
  } finally {
    await setMockToolError(server, null).catch(() => null)
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/shared/**',
]

export const toolErrorLayoutCases = [
  {
    name: 'tools/error-layout-panel',
    run: panelCase,
    needsSeed: false,
    serverEnv: { E2E_TOOL_FAIL: '1' },
  },
  {
    name: 'tools/error-layout-bar',
    run: barCase,
    needsSeed: false,
  },
]
