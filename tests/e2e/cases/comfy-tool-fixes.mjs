import fs from 'node:fs/promises'

import {
  assertDetailsPopoverFits,
  gotoTab,
  openApp,
  pickerTab,
  setView,
  waitForLabel,
  waitPicker,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250
const VIDEO = await fs.readFile(new URL('../../fixtures/media/sample.mp4', import.meta.url))
const IMAGE = await fs.readFile(new URL('../../fixtures/media/sample.png', import.meta.url))
const RAW_TOOL_ERROR = 'upai:job_failed: 12: Value not in list'
const READABLE_TOOL_ERROR =
  'ComfyUI rejected the workflow: SeedVR2VideoUpscaler (node 12) got invalid settings. Update the workflow in ComfyUI.'

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function pressEscape(driver) {
  const key = {
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  }

  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown' })
  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' })
}

async function uploadFile(server, name, type, bytes) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type }), name)

  const response = await fetch(`${server.baseUrl}/api/uploads`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}` },
    body: form,
  })

  if (!response.ok) {
    throw new Error(`Upload ${name}: ${String(response.status)} ${await response.text()}`)
  }

  const [item] = await response.json()
  return item
}

async function setMockToolError(server, message) {
  await server.api('/api/dev/custom-mock/tool-error', {
    method: 'POST',
    body: JSON.stringify({ message }),
  })
}

async function waitToolDone(server, id) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`Tool ${id} ended ${record.status}: ${JSON.stringify(record.error)}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`Tool ${id} timed out`)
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

async function rowsOf(driver, selector) {
  return driver.evaluate(`(() => {
    return [...document.querySelectorAll(${JSON.stringify(selector)} + ' [data-model-option]')].map((node) => {
      return {
        text: (node.innerText ?? '').trim(),
        title: node.getAttribute('title') ?? '',
        isDisabled: node.getAttribute('aria-disabled') === 'true',
      }
    })
  })()`)
}

async function openModelSelect(driver, rootSelector, label) {
  const selector = `[role="radiogroup"][aria-label=${JSON.stringify(label)}]`
  const clicked = await driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(rootSelector)})
    if (root === null) return false
    const trigger = [...root.querySelectorAll('[aria-label=${JSON.stringify(label)}]')].find((node) => {
      return node.getClientRects().length > 0
    })
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} trigger in ${rootSelector}`)
  }

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(selector)})`,
    WAIT_MS,
    `the ${label} list`,
  )

  return rowsOf(driver, selector)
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
    throw new Error(`No enabled ${name} engine`)
  }
}

async function panelErrorSummary(driver, selector) {
  return driver.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(selector)})
    if (root === null) return null
    return {
      text: root.innerText,
      indicatorCount: root.querySelectorAll('[data-error-indicator]').length,
    }
  })()`)
}

async function openViewerTool(driver, itemId, menuLabel, panelSelector) {
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`#history-item-${itemId} [role="button"]`)})`,
    WAIT_MS,
    'the history tile',
  )
  await driver.click(`#history-item-${itemId} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(menuLabel)}
    })
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${menuLabel} menu item is not usable`)
  }

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(panelSelector)})`,
    WAIT_MS,
    `the ${menuLabel} panel`,
  )
}

async function chooseCustomUpscale(driver, name) {
  const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
  assert(
    rows.some((row) => {
      return row.text.includes(name) && !row.isDisabled
    }),
    `Missing custom upscaler ${name}`,
  )

  await chooseEngine(driver, '[role="radiogroup"][aria-label="Upscale model"]', name)
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="Upscale model"]')`,
    5_000,
    'the upscale model list to close',
  )
}

async function videoToolVersionCase(context) {
  const { server } = context
  const upload = await uploadFile(server, 'comfy-tool.mp4', 'video/mp4', VIDEO)
  let savedId = null

  try {
    const tool = await server.api('/api/tools', {
      method: 'POST',
      body: JSON.stringify({
        role: 'smooth_motion',
        engine: 'custom',
        source: { uploadId: upload.id },
        fromVersionId: null,
        inputs: { mode: '2x' },
        origin: { kind: 'tool', tool: 'smooth_motion', options: {} },
        destination: 'new-item',
        binding: {
          provider: 'custom',
          endpointId: 'mock-ready',
          modelId: 'core-interpolate',
          pricing: { mode: 'model', usd: 0 },
        },
      }),
    })

    const done = await waitToolDone(server, tool.id)
    savedId = done.savedAs

    if (typeof savedId !== 'string') {
      throw new Error(`The video tool saved no item: ${JSON.stringify(done)}`)
    }

    const stack = await server.api(`/api/edits/${savedId}`)
    const versions = Array.isArray(stack.versions) ? stack.versions : []
    const result = versions.find((version) => {
      return version.toolId === tool.id
    })

    assert(versions.length === 2, `Expected 2 versions, got ${String(versions.length)}`)
    assert(result !== undefined, 'The video tool result version is missing')
    assert(result.width > 0 && result.height > 0, 'The video tool result has no size')
  } finally {
    if (savedId !== null) {
      await server.api(`/api/generations/${savedId}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

async function toolDetailsCase(context) {
  const { driver, server } = context
  const upload = await uploadFile(server, 'comfy-details.png', 'image/png', IMAGE)
  let savedId = null

  try {
    const tool = await server.api('/api/tools', {
      method: 'POST',
      body: JSON.stringify({
        role: 'upscale',
        engine: 'custom',
        source: { uploadId: upload.id },
        fromVersionId: null,
        inputs: { scale: 2 },
        origin: { kind: 'tool', tool: 'upscale', options: {} },
        destination: 'new-item',
        binding: {
          provider: 'custom',
          endpointId: 'mock-ready',
          modelId: 'core-upscale-image-3b',
          pricing: { mode: 'model', usd: 0 },
        },
      }),
    })

    const done = await waitToolDone(server, tool.id)
    savedId = done.savedAs

    if (typeof savedId !== 'string') {
      throw new Error(`The image tool saved no item: ${JSON.stringify(done)}`)
    }

    const image = await server.api(`/api/images/${savedId}`)
    const outputId = image.outputs[0].id

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${outputId}')`,
      WAIT_MS,
      'the tool image tile',
    )
    await driver.click(`#history-item-${outputId} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-details-panel] [data-tool-details]')`,
      WAIT_MS,
      'the tool details panel',
    )
    await driver.waitFor(
      `document.querySelector('[role="dialog"] [data-details-panel] [data-endpoint-badge]') !== null`,
      WAIT_MS,
      'the endpoint badge',
    )

    const view = await driver.evaluate(`(() => {
      const panel = document.querySelector('[role="dialog"] [data-details-panel]')
      return {
        badge: panel.querySelector('[data-endpoint-badge]')?.textContent?.trim() ?? null,
        details: panel.querySelector('[data-tool-details]')?.innerText ?? '',
        hasPrice: panel.querySelector('[data-price-pill]') !== null,
      }
    })()`)

    assert(view.badge === 'CU1', `Endpoint badge is ${String(view.badge)}`)
    assert(
      view.details.includes('Endpoint: Mock ComfyUI'),
      `Details show ${JSON.stringify(view.details)}`,
    )
    assert(!view.hasPrice, 'A free local endpoint still shows a price pill')
    console.log(`# screenshot ${await driver.captureScreenshot('comfy-tool-details')}`)
  } finally {
    if (savedId !== null) {
      await server.api(`/api/images/${savedId}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

async function nodeErrorCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e comfy node error ${String(Date.now())}`)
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
    await openViewerTool(driver, output.id, 'Upscale', '[data-upscale-popover]')
    await chooseCustomUpscale(driver, 'SeedVR2 3B')
    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await waitToolFailed(server, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover] [data-error-indicator]')`,
      WAIT_MS,
      'the upscale error indicator',
    )

    const popover = await panelErrorSummary(driver, '[data-upscale-popover]')

    assert(
      popover !== null &&
        popover.indicatorCount === 1 &&
        !popover.text.includes(RAW_TOOL_ERROR) &&
        !popover.text.includes(READABLE_TOOL_ERROR),
      `The upscale popover still shows inline error text: ${JSON.stringify(popover)}`,
    )

    await driver.click('[data-upscale-popover] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(READABLE_TOOL_ERROR)})`,
      WAIT_MS,
      'the readable upscale error in the indicator popover',
    )
    assert(
      !(await driver.evaluate(
        `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
      )),
      'The raw upscale error is visible before Details',
    )

    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-run][data-edit-status="failed"]')`,
      WAIT_MS,
      'the failed upscale run row',
    )

    for (let index = 0; index < 3; index += 1) {
      await pressEscape(driver)
      await sleep(150)
    }

    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      WAIT_MS,
      'the source image tile',
    )
    await driver.click(`#history-item-${output.id} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-edit-run]')`,
      WAIT_MS,
      'the failed run row',
    )

    const row = await driver.evaluate(`(() => {
      const node = document.querySelector('[role="dialog"] [data-edit-run]')
      return node === null ? null : node.innerText
    })()`)

    assert(
      typeof row === 'string' && row.includes(READABLE_TOOL_ERROR),
      `The failed run row shows ${JSON.stringify(row)}`,
    )

    const clicked = await driver.evaluate(`(() => {
      const row = document.querySelector('[role="dialog"] [data-edit-run]')
      if (row === null) return false
      const button = [...row.querySelectorAll('button')].find((node) => {
        return node.innerText.trim() === 'Details'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`)

    assert(clicked, 'The failed run row has no Details button')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
      WAIT_MS,
      'the raw error under Details',
    )
    await assertDetailsPopoverFits({
      driver,
      rawText: RAW_TOOL_ERROR,
      label: 'failed run Details',
      boundarySelector: '[role="dialog"]',
    })
    console.log(`# screenshot ${await driver.captureScreenshot('comfy-tool-error')}`)
  } finally {
    await setMockToolError(server, null).catch(() => null)
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function barErrorCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e comfy bar error ${String(Date.now())}`)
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
    await driver.click('[data-image-prompt-bar] [data-model-chip]')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-picker-row="upscale"]')`,
      WAIT_MS,
      'the Upscale tool row',
    )
    await driver.click('[data-tool-picker-row="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
      WAIT_MS,
      'the image upscale tool bar',
    )
    await driver.click('[data-image-prompt-bar] [data-tool-bar-input]')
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

    await driver.click('[data-image-prompt-bar] [aria-label="Tool model"]')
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
    await driver.click('[data-image-prompt-bar] [data-tool-bar-primary]')
    await waitToolFailed(server, 'upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar] [data-error-indicator]')`,
      WAIT_MS,
      'the bar error indicator',
    )

    const bar = await panelErrorSummary(driver, '[data-image-prompt-bar]')

    assert(
      bar !== null &&
        bar.indicatorCount === 1 &&
        !bar.text.includes(RAW_TOOL_ERROR) &&
        !bar.text.includes(READABLE_TOOL_ERROR),
      `The bar still shows inline error text: ${JSON.stringify(bar)}`,
    )

    await driver.click('[data-image-prompt-bar] [data-error-indicator]')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(READABLE_TOOL_ERROR)})`,
      WAIT_MS,
      'the readable bar error in the indicator popover',
    )
    assert(
      !(await driver.evaluate(
        `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
      )),
      'The raw bar error is visible before Details',
    )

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

    assert(clicked, 'The bar error indicator has no Details button')
    await driver.waitFor(
      `document.body.innerText.includes(${JSON.stringify(RAW_TOOL_ERROR)})`,
      WAIT_MS,
      'the raw bar error under Details',
    )
    await assertDetailsPopoverFits({
      driver,
      rawText: RAW_TOOL_ERROR,
      label: 'bar error Details',
      boundarySelector: '[data-image-prompt-bar]',
    })
    console.log(`# screenshot ${await driver.captureScreenshot('comfy-bar-error-indicator')}`)
  } finally {
    await setMockToolError(server, null).catch(() => null)
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function customResultSizeCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e comfy result size ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openViewerTool(driver, output.id, 'Upscale', '[data-upscale-popover]')
    await chooseCustomUpscale(driver, 'SeedVR2 3B')

    const label = await driver.evaluate(`(() => {
      const panel = document.querySelector('[data-upscale-popover]')
      if (panel === null) return null
      const line = [...panel.querySelectorAll('p')].find((node) => {
        const text = node.innerText.trim()
        return text.startsWith('Result') || text === 'Size set by the engine'
      })
      return line === undefined ? null : line.innerText.trim()
    })()`)

    assert(label === 'Result 2048 × 2048', `The custom result size reads ${String(label)}`)
    console.log(`# screenshot ${await driver.captureScreenshot('comfy-upscale-result-size')}`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function smoothChipCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.click('[data-generator-panel] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row="smooth_motion"]')`,
    WAIT_MS,
    'the Smooth motion tool row',
  )
  await driver.click('[data-tool-picker-row="smooth_motion"]')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-settings] [aria-label="Tool model"]')`,
    WAIT_MS,
    'the video tool model chip',
  )
  await driver.click('[data-video-tool-settings] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[role="radiogroup"][aria-label="Model"] [data-model-option]')`,
    WAIT_MS,
    'the video tool model list',
  )
  await chooseEngine(driver, '[role="radiogroup"][aria-label="Model"]', 'FILM Frame Interpolation')
  await pressEscape(driver)
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="Model"]')`,
    WAIT_MS,
    'the video tool model list to close',
  )

  const chip = await driver.evaluate(`(() => {
    const button = document.querySelector('[data-video-tool-settings] [aria-label="Tool model"]')
    if (button === null) return null
    const span = button.querySelector('span.truncate')
    const style = span === null ? null : getComputedStyle(span)
    return {
      title: button.getAttribute('title'),
      text: button.innerText.trim(),
      hasEllipsis: style?.textOverflow === 'ellipsis' && style.overflow === 'hidden',
    }
  })()`)

  assert(chip !== null, 'The smooth motion engine chip is missing')
  assert(chip.title === 'FILM Frame Interpolation', `The chip title is ${String(chip.title)}`)
  assert(chip.text.includes('FILM'), `The chip text is ${String(chip.text)}`)
  assert(!chip.text.includes('Frame Interpolation'), `The chip text is ${String(chip.text)}`)
  assert(chip.hasEllipsis, 'The chip label cannot ellipsize')

  await driver.hover('[data-video-tool-settings] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => (node.textContent ?? '').includes('Tool model: FILM Frame Interpolation'))`,
    WAIT_MS,
    'the smooth motion model chip tooltip',
  )
  await pressEscape(driver)
  console.log(`# screenshot ${await driver.captureScreenshot('comfy-smooth-chip')}`)
}

export const widths = [1440]

export const globs = [
  'src/features/tools/**',
  'src/features/generator/**',
  'src/features/history/**',
  'src/core/tools/**',
  'src/server/jobs/**',
  'src/server/providers/mock/**',
]

export const comfyToolFixCases = [
  {
    name: 'tools/comfy-video-tool-version',
    run: videoToolVersionCase,
    needsSeed: false,
  },
  {
    name: 'tools/comfy-tool-details-endpoint',
    run: toolDetailsCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'tools/comfy-node-error-readable',
    run: nodeErrorCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'tools/comfy-bar-error-indicator',
    run: barErrorCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'tools/comfy-upscale-result-size',
    run: customResultSizeCase,
    needsSeed: false,
  },
  {
    name: 'tools/comfy-smooth-chip-tooltip',
    run: smoothChipCase,
    needsSeed: false,
  },
]
