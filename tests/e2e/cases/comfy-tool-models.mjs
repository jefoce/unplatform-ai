import fs from 'node:fs/promises'
import path from 'node:path'

import { clickLabelPrefix, gotoTab, openApp, setDpr, setView } from '../lib/dom.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const PACK_IDS = [
  'core-upscale-image-7b',
  'core-upscale-image-3b',
  'core-upscale-video',
  'core-restore',
  'core-remove-background',
  'core-interpolate',
]
const PACK_NAMES = [
  'SeedVR2 3B Image Upscale',
  'SeedVR2 7B Image Upscale',
  'SeedVR2 Video Upscale',
  'SeedVR2 Detail Restore',
  'BiRefNet HR Background Removal',
  'GMFSS Frame Interpolation',
]
const PACK_ENDPOINTS = ['mock-ready', 'mock-stale', 'mock-invalid', 'mock-unreachable']
const UNREACHABLE_REASON = 'ComfyUI is not reachable'

function tileOf(id) {
  return `#history-item-${id}`
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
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

async function setReachability(server, reachableId) {
  for (const id of PACK_ENDPOINTS) {
    await server.api('/api/dev/custom-mock/reachable', {
      method: 'POST',
      body: JSON.stringify({ id, isReachable: id === reachableId, isChecking: false }),
    })
  }
}

function assertEngine(rows, name, wantDisabled) {
  const matches = rows.filter((entry) => {
    return entry.text.includes(name)
  })

  if (matches.length !== 1) {
    throw new Error(
      `Found ${String(matches.length)} ${name} engines in ${JSON.stringify(rows.map((entry) => entry.text))}`,
    )
  }

  const [row] = matches

  if (row.isDisabled !== wantDisabled) {
    throw new Error(`The ${name} engine disabled=${String(row.isDisabled)}`)
  }

  if (wantDisabled && !`${row.text} ${row.title}`.includes(UNREACHABLE_REASON)) {
    throw new Error(`The ${name} engine shows no unreachable reason`)
  }

  return row
}

async function rowsOf(driver, selector) {
  return driver.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${selector} [data-model-option]`)})].map((node) => {
    return {
      text: (node.innerText ?? '').trim(),
      title: node.getAttribute('title') ?? '',
      badge: node.querySelector('[data-endpoint-badge]')?.textContent?.trim() ?? null,
      isDisabled: node.getAttribute('aria-disabled') === 'true',
      isSelected: node.getAttribute('aria-checked') === 'true',
    }
  })`)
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

async function openViewerTool(driver, itemId, menuLabel, panelSelector) {
  await driver.click(`${tileOf(itemId)} [role="button"]`)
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

async function closeViewer(driver) {
  for (let index = 0; index < 3; index += 1) {
    await pressEscape(driver)
    await sleep(150)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Tools"]')`,
    WAIT_MS,
    'the viewer to close',
  )
}

async function assertPickerHasNoPack(context, kind, tab) {
  const { driver, width } = context
  await gotoTab(driver, tab)

  const clicked = await driver.evaluate(`(() => {
    const chips = [...document.querySelectorAll('[data-demo-model-trigger=${JSON.stringify(kind)}]')]
    const chip = chips.find((node) => {
      return node.getClientRects().length > 0
    })
    if (chip === undefined) return false
    chip.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${kind} generation model chip`)
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the generation model picker',
  )

  // Scope to the picker, so a tool run card in the history behind it does not match.
  const text = await driver.evaluate(`(() => {
    const search = document.querySelector('[aria-label="Search models"]')
    return search?.closest('[data-radix-popper-content-wrapper]')?.innerText ?? ''
  })()`)

  for (const name of [...PACK_IDS, ...PACK_NAMES]) {
    if (text.includes(name)) {
      throw new Error(`The ${kind} generation picker shows ${name}`)
    }
  }

  await driver.captureScreenshot(`comfy-picker-${kind}-${String(width)}`)
  await pressEscape(driver)
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the generation model picker to close',
  )
}

async function enterPromptToolMode(driver, toolKind) {
  const clicked = await driver.evaluate(`(() => {
    const chips = [...document.querySelectorAll('[data-demo-model-trigger="image"]')]
    const chip = chips.find((node) => {
      return node.getClientRects().length > 0
    })
    if (chip === undefined) return false
    chip.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No image generation model chip')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row=${JSON.stringify(toolKind)}]')`,
    WAIT_MS,
    `the ${toolKind} tool row`,
  )

  const isTool = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-tool-picker-row=${JSON.stringify(toolKind)}]')
    if (row === null || row.disabled) return false
    row.click()
    return true
  })()`)

  if (!isTool) {
    throw new Error(`The ${toolKind} tool row is not usable`)
  }

  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Tool model"]')`,
    WAIT_MS,
    'the prompt bar tool model chip',
  )
}

async function assertPromptToolEngines(driver, expected, wantDisabled) {
  const rows = await openModelSelect(driver, 'body', 'Tool model')
  const names = Array.isArray(expected) ? expected : [expected]

  for (const name of names) {
    const row = assertEngine(rows, name, wantDisabled)

    if (row.badge === null) {
      throw new Error(`The ${name} engine shows no endpoint badge`)
    }
  }

  await pressEscape(driver)
}

async function selectRecords(driver, prompts) {
  const clicked = await driver.evaluate(`(() => {
    let count = 0
    for (const prompt of ${JSON.stringify(prompts)}) {
      const box = window.__e2e.all('[role="checkbox"]').find((node) => {
        return (node.getAttribute('aria-label') ?? '').includes(prompt)
      })
      if (box === undefined) continue
      box.click()
      count += 1
    }
    return count
  })()`)

  if (clicked !== prompts.length) {
    throw new Error(`Selected ${String(clicked)} of ${String(prompts.length)} records`)
  }

  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(`${String(prompts.length)} selected`)})`,
    10_000,
    'the selection count',
  )
}

async function clearSelection(driver) {
  await driver.evaluate(`(() => {
    const button = window.__e2e.all('[aria-label]').find((node) => {
      return node.getAttribute('aria-label') === 'Clear selection'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  await driver.waitFor(
    `(() => {
      const toolbar = document.querySelector('[role="toolbar"]')
      return toolbar === null || toolbar.inert === true
    })()`,
    15_000,
    'the selection to clear',
  )
}

async function openSelectionUpscale(driver, prompts) {
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await selectRecords(driver, prompts)

  const opened = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[role="toolbar"] button').find((node) => {
      return node.innerText.trim() === 'Upscale' && node.getClientRects().length > 0
    })
    if (button === undefined || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The selection Upscale action is not usable')
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-upscale-popover]')`,
    15_000,
    'the selection Upscale panel',
  )
}

async function installToolCapture(driver) {
  await driver.evaluate(`(() => {
    if (window.__comfyToolPosts !== undefined) return true
    window.__comfyToolPosts = []
    const original = window.fetch
    window.fetch = async function (...args) {
      const response = await original.apply(this, args)
      const input = args[0]
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      const method = (args[1]?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      if (method === 'POST' && url.includes('/api/tools') && response.ok) {
        response.clone().json().then((body) => {
          window.__comfyToolPosts.push(body)
        }).catch(() => {})
      }
      return response
    }
    return true
  })()`)
}

async function toolPostIndex(driver) {
  return driver.evaluate('window.__comfyToolPosts.length')
}

async function toolRecordFromPage(driver, id) {
  return driver.evaluate(`fetch('/api/tools/${id}', { headers: { accept: 'application/json' } }).then((res) => {
    if (res.status === 404) return null
    if (!res.ok) throw new Error('tool ' + res.status)
    return res.json()
  })`)
}

async function waitToolPost(driver, from, role) {
  const deadline = Date.now() + 15_000

  while (Date.now() < deadline) {
    const posts = await driver.evaluate('window.__comfyToolPosts')
    const record = posts.slice(from).find((entry) => {
      return entry.role === role && entry.engine === 'custom'
    })

    if (!isNilRecord(record)) {
      return record
    }

    await sleep(100)
  }

  return null
}

async function newToolRecord(driver, from, role) {
  const record = await waitToolPost(driver, from, role)

  if (isNilRecord(record)) {
    throw new Error(`No ${role} tool run reached the mock endpoint`)
  }

  if (record.binding?.endpointId !== 'mock-ready') {
    throw new Error(`The ${role} run went to ${String(record.binding?.endpointId)}`)
  }

  const doneDeadline = Date.now() + WAIT_MS

  while (Date.now() < doneDeadline) {
    const current = await toolRecordFromPage(driver, record.id)

    if (current === null) {
      return record
    }

    if (current.status === 'completed') {
      return current
    }

    if (current.status === 'failed') {
      throw new Error(`The ${role} run failed: ${JSON.stringify(current.error)}`)
    }

    await sleep(100)
  }

  throw new Error(`The ${role} run did not finish`)
}

function isNilRecord(record) {
  return record === undefined || record === null
}

async function runUpscaleImage(context, outputId) {
  const { driver } = context
  const from = await toolPostIndex(driver)

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openViewerTool(driver, outputId, 'Upscale', '[data-upscale-popover]')

  const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
  assertEngine(rows, 'ComfyUI · SeedVR2 3B', false)
  assertEngine(rows, 'ComfyUI · SeedVR2 7B', false)

  await driver.captureScreenshot(`comfy-upscale-${String(context.width)}`)
  await chooseEngine(driver, '[role="radiogroup"][aria-label="Upscale model"]', 'SeedVR2 3B')
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="Upscale model"]')`,
    5_000,
    'the upscale model list to close',
  )
  await driver.click('[data-upscale-popover] [data-upscale-run]')

  await newToolRecord(driver, from, 'upscale')
  await closeViewer(driver)
}

async function runRestore(context, outputId) {
  const { driver } = context
  const from = await toolPostIndex(driver)

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openViewerTool(driver, outputId, 'Restore', '[data-restore-panel]')

  const rows = await rowsOf(driver, '[data-restore-panel] [aria-label="Restore engines"]')
  assertEngine(rows, 'ComfyUI · SeedVR2 Detail Restore', false)

  await driver.captureScreenshot(`comfy-restore-${String(context.width)}`)
  await chooseEngine(
    driver,
    '[data-restore-panel] [aria-label="Restore engines"]',
    'SeedVR2 Detail Restore',
  )
  await driver.click('[data-restore-panel] [data-tool-primary]')

  await newToolRecord(driver, from, 'restore')
  await closeViewer(driver)
}

async function runRemoveBackground(context, outputId) {
  const { driver } = context
  const from = await toolPostIndex(driver)

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await openViewerTool(driver, outputId, 'Remove background', '[data-matting-popover]')

  const rows = await openModelSelect(driver, '[data-matting-popover]', 'Background remover model')
  assertEngine(rows, 'ComfyUI · BiRefNet HR', false)

  await chooseEngine(
    driver,
    '[role="radiogroup"][aria-label="Background remover model"]',
    'BiRefNet HR',
  )
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="Background remover model"]')`,
    5_000,
    'the background remover list to close',
  )
  await driver.click('[data-matting-popover] [data-matting-run]')

  await newToolRecord(driver, from, 'remove_background')
  await closeViewer(driver)
}

async function runUpscaleVideo(context, recordId) {
  const { driver } = context
  const from = await toolPostIndex(driver)

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await openViewerTool(driver, recordId, 'Upscale', '[data-upscale-popover]')

  const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
  assertEngine(rows, 'ComfyUI · SeedVR2 Video Upscale', false)

  await chooseEngine(driver, '[role="radiogroup"][aria-label="Upscale model"]', 'SeedVR2 Video')
  await driver.waitFor(
    `!window.__e2e.exists('[role="radiogroup"][aria-label="Upscale model"]')`,
    5_000,
    'the upscale model list to close',
  )
  await driver.click('[data-upscale-popover] [data-upscale-run]')

  await newToolRecord(driver, from, 'upscale_video')
  await closeViewer(driver)
}

async function runInterpolate(context, recordId) {
  const { driver } = context
  const from = await toolPostIndex(driver)

  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await openViewerTool(driver, recordId, 'Smooth motion', '[data-smooth-panel]')

  const rows = await rowsOf(driver, '[data-smooth-panel] [aria-label="Tool engine"]')
  assertEngine(rows, 'ComfyUI · GMFSS Frame Interpolation', false)

  await chooseEngine(driver, '[data-smooth-panel] [aria-label="Tool engine"]', 'GMFSS')
  await driver.click('[data-smooth-panel] [data-tool-primary]')

  await newToolRecord(driver, from, 'smooth_motion')
  await closeViewer(driver)
}

async function assertSurfaceDisabled(context, surface) {
  const { driver } = context

  if (surface === 'upscale-image') {
    await openViewerTool(driver, context.imageOutputId, 'Upscale', '[data-upscale-popover]')
    const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
    assertEngine(rows, 'ComfyUI · SeedVR2 3B', true)
    assertEngine(rows, 'ComfyUI · SeedVR2 7B', true)
    await pressEscape(driver)
    await closeViewer(driver)

    return
  }

  if (surface === 'restore') {
    await openViewerTool(driver, context.imageOutputId, 'Restore', '[data-restore-panel]')
    const rows = await rowsOf(driver, '[data-restore-panel] [aria-label="Restore engines"]')
    assertEngine(rows, 'ComfyUI · SeedVR2 Detail Restore', true)
    await closeViewer(driver)

    return
  }

  if (surface === 'remove-background') {
    await openViewerTool(
      driver,
      context.imageOutputId,
      'Remove background',
      '[data-matting-popover]',
    )
    const rows = await openModelSelect(driver, '[data-matting-popover]', 'Background remover model')
    assertEngine(rows, 'ComfyUI · BiRefNet HR', true)
    await pressEscape(driver)
    await closeViewer(driver)

    return
  }

  if (surface === 'upscale-video') {
    await openViewerTool(driver, context.videoId, 'Upscale', '[data-upscale-popover]')
    const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
    assertEngine(rows, 'ComfyUI · SeedVR2 Video Upscale', true)
    await pressEscape(driver)
    await closeViewer(driver)

    return
  }

  if (surface === 'interpolate') {
    await openViewerTool(driver, context.videoId, 'Smooth motion', '[data-smooth-panel]')
    const rows = await rowsOf(driver, '[data-smooth-panel] [aria-label="Tool engine"]')
    assertEngine(rows, 'ComfyUI · GMFSS Frame Interpolation', true)
    await closeViewer(driver)

    return
  }

  if (surface === 'selection') {
    await openSelectionUpscale(driver, context.imagePrompts)
    const rows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
    assertEngine(rows, 'ComfyUI · SeedVR2 3B', true)
    assertEngine(rows, 'ComfyUI · SeedVR2 7B', true)
    await pressEscape(driver)
    await clearSelection(driver)

    return
  }

  throw new Error(`Unknown surface ${surface}`)
}

async function assertSettingsCounts(context) {
  const { driver, server } = context
  const overview = await server.api('/api/endpoints')
  const catalog = await server.api('/api/models')
  const endpoint = overview.endpoints.find((entry) => {
    return entry.id === 'mock-ready'
  })

  if (endpoint === undefined) {
    throw new Error('The mock-ready endpoint is missing')
  }

  const entries = catalog.entries.filter((entry) => {
    return entry.source.instanceId === endpoint.id && entry.preset !== undefined
  })
  const videoCount = entries.filter((entry) => {
    return entry.preset.duration !== undefined
  }).length
  const imageCount = entries.length - videoCount

  if (endpoint.videoCount !== videoCount || endpoint.imageCount !== imageCount) {
    throw new Error(
      `Settings counts ${String(endpoint.videoCount)} video, ${String(endpoint.imageCount)} image, catalog ${String(videoCount)}, ${String(imageCount)}`,
    )
  }

  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.exists('[data-endpoint-row]')`,
    WAIT_MS,
    'the settings endpoint rows',
  )

  const text = await driver.evaluate(
    `[...document.querySelectorAll('[data-endpoint-text]')].map((node) => node.innerText).join(' ')`,
  )

  if (!text.includes(`${String(videoCount)} video, ${String(imageCount)} image models`)) {
    throw new Error(`The settings row text has no generation count: ${text}`)
  }

  await pressEscape(driver)
  await driver.waitFor(
    `!window.__e2e.exists('[data-endpoint-row]')`,
    WAIT_MS,
    'the settings dialog to close',
  )
}

async function writeOldToolRecord(server, record, presetId) {
  const file = path.join(server.storageRoot, 'videos', `${record.id}.json`)
  const raw = JSON.parse(await fs.readFile(file, 'utf8'))

  raw.provider = 'custom'
  raw.preset = { ...raw.preset, id: presetId, title: 'SeedVR2 Video Upscale', slug: 'custom' }
  raw.input = { ...raw.input, presetId }
  raw.source = {
    kind: 'custom',
    instanceId: 'mock-ready',
    badge: 'CU1',
    presetTitle: 'SeedVR2 Video Upscale',
    workflowName: 'Upscale workflow',
    endpointLabel: 'Mock ComfyUI',
    local: true,
  }

  await fs.writeFile(file, JSON.stringify(raw))

  return raw.id
}

async function assertHistoryFilterHidesToolModel(context, recordId) {
  const { driver } = context
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(recordId))})`,
    WAIT_MS,
    'the old tool record tile',
  )
  await driver.click('[data-landmark="filter-trigger"]')
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the history filter panel',
  )
  await driver.waitFor(
    `(() => {
      const panel = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
        return node.innerText.includes('Liked only')
      })
      return panel !== undefined && panel.innerText.includes('Wan 3.0')
    })()`,
    WAIT_MS,
    'the history model facets',
  )

  const text = await driver.evaluate(`(() => {
    const panel = [...document.querySelectorAll('[role="dialog"]')].find((node) => {
      return node.innerText.includes('Liked only')
    })
    return panel === null || panel === undefined ? null : panel.innerText
  })()`)

  if (text === null) {
    throw new Error('The history filter panel did not open')
  }

  for (const name of [...PACK_IDS, ...PACK_NAMES, 'SeedVR2 Video Upscale']) {
    if (text.includes(name)) {
      throw new Error(`The history model filter shows ${name}`)
    }
  }

  await pressEscape(driver)
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]')`,
    WAIT_MS,
    'the history filter panel to close',
  )
}

async function reuseToolModelRecord(context, recordId) {
  const { driver } = context
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tileOf(recordId))})`,
    WAIT_MS,
    'the old tool record tile',
  )
  await driver.mouseClick(`${tileOf(recordId)} [aria-label="More actions"]`)
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, 10_000, 'the more menu')
  await driver.clickText('Reuse prompt')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    'the video tool mode',
  )

  const label = await driver.evaluate(`(() => {
    const trigger = [...document.querySelectorAll('[aria-label="Tool model"]')].find((node) => {
      return node.getClientRects().length > 0
    })
    return trigger === undefined ? null : trigger.innerText
  })()`)

  if (label === null || !label.includes('SeedVR2 Video Upscale')) {
    throw new Error(`The reused tool shows no engine: ${String(label)}`)
  }
}

async function assertStoredToolModelResets(context, presetId) {
  const { driver } = context
  const seeded = await driver.evaluate(`(() => {
    const raw = localStorage.getItem('unplatform-ai:draft')
    if (raw === null) return false
    const data = JSON.parse(raw)
    data.state.presetId = ${JSON.stringify(presetId)}
    data.state.modelTitle = 'SeedVR2 Video Upscale'
    data.state.modelBadge = 'CU1'
    localStorage.setItem('unplatform-ai:draft', JSON.stringify(data))
    return true
  })()`)

  if (seeded !== true) {
    throw new Error('The video draft was not stored')
  }

  await openApp(context)
  await driver.waitFor(
    `document.body.innerText.includes('Switched to Wan 3.0.')`,
    WAIT_MS,
    'the tool model swap toast',
  )

  const label = await driver.evaluate(`(() => {
    const chips = [...document.querySelectorAll('[data-demo-model-trigger="video"]')]
    const chip = chips.find((node) => {
      return node.getClientRects().length > 0
    })
    return chip === undefined ? null : chip.innerText
  })()`)

  if (label === null || !label.includes('Wan 3.0')) {
    throw new Error(`The stored tool model stayed selected: ${String(label)}`)
  }
}

async function comfyToolModelsCase(context) {
  const { driver, server, width } = context
  const stamp = String(Date.now())
  const imagePrompts = [`e2e comfy ${stamp} a`, `e2e comfy ${stamp} b`]
  let firstImage = null
  let secondImage = null
  let video = null
  let toolVideo = null

  try {
    firstImage = await seedImage(server, imagePrompts[0])
    secondImage = await seedImage(server, imagePrompts[1])
    video = await seedVideo(server, `e2e comfy ${stamp} video`, {
      duration: 5,
      resolution: '480p',
    })
    toolVideo = await seedVideo(server, `e2e comfy ${stamp} old tool`, {
      duration: 5,
      resolution: '480p',
    })

    const outputs = [firstImage, secondImage].map((record) => {
      return record.outputs.find((entry) => entry.status === 'saved')?.id
    })
    const [imageOutputId] = outputs

    if (outputs.some((id) => id === undefined) || imageOutputId === undefined) {
      throw new Error('A seeded image has no saved output')
    }

    await setReachability(server, 'mock-ready')
    await openApp(context)
    await installToolCapture(driver)
    await setDpr(driver, 2)

    await assertPickerHasNoPack(context, 'image', 'Image')
    await assertPickerHasNoPack(context, 'video', 'Video')

    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(imageOutputId))})`,
      WAIT_MS,
      'the first image tile',
    )

    await openSelectionUpscale(driver, imagePrompts)
    const selectionRows = await openModelSelect(driver, '[data-upscale-popover]', 'Upscale model')
    assertEngine(selectionRows, 'ComfyUI · SeedVR2 3B', false)
    assertEngine(selectionRows, 'ComfyUI · SeedVR2 7B', false)
    await pressEscape(driver)
    await clearSelection(driver)

    await runUpscaleImage({ ...context, imageOutputId }, imageOutputId)
    await runRestore({ ...context, imageOutputId }, imageOutputId)
    await runRemoveBackground({ ...context, imageOutputId }, imageOutputId)
    await runUpscaleVideo({ ...context, videoId: video.id }, video.id)
    await runInterpolate({ ...context, videoId: video.id }, video.id)

    await gotoTab(driver, 'Image')
    await enterPromptToolMode(driver, 'upscale')
    const toolRows = await openModelSelect(driver, 'body', 'Tool model')
    assertEngine(toolRows, 'ComfyUI · SeedVR2 3B', false)
    assertEngine(toolRows, 'ComfyUI · SeedVR2 7B', false)
    await pressEscape(driver)

    await assertSettingsCounts(context)

    const toolPresetId = 'custom.mock-ready.core-upscale-video'

    await writeOldToolRecord(server, toolVideo, toolPresetId)
    await server.restart()
    await setReachability(server, 'mock-ready')
    await openApp(context)
    await installToolCapture(driver)
    await setDpr(driver, 2)
    await assertHistoryFilterHidesToolModel(context, toolVideo.id)
    await reuseToolModelRecord(context, toolVideo.id)
    await assertStoredToolModelResets(context, toolPresetId)

    await setReachability(server, '')
    await openApp(context)
    await installToolCapture(driver)
    await setDpr(driver, 2)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    for (const surface of ['selection', 'upscale-image', 'restore', 'remove-background']) {
      await assertSurfaceDisabled(
        { ...context, imageOutputId, videoId: video.id, imagePrompts },
        surface,
      )
    }

    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')

    for (const surface of ['upscale-video', 'interpolate']) {
      await assertSurfaceDisabled(
        { ...context, imageOutputId, videoId: video.id, imagePrompts },
        surface,
      )
    }

    await gotoTab(driver, 'Image')
    await enterPromptToolMode(driver, 'upscale')
    await assertPromptToolEngines(driver, ['ComfyUI · SeedVR2 3B', 'ComfyUI · SeedVR2 7B'], true)

    console.log(`comfy tool models ${String(width)} ok`)
  } finally {
    await server.api('/api/dev/custom-mock/reset', { method: 'POST' }).catch(() => null)

    for (const record of [firstImage, secondImage]) {
      if (record !== null) {
        await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
      }
    }

    for (const record of [video, toolVideo]) {
      if (record !== null) {
        await server.api(`/api/videos/${record.id}`, { method: 'DELETE' }).catch(() => null)
      }
    }
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/generator/**',
  'src/server/providers/mock/**',
]

export const comfyToolModelCases = [
  {
    name: 'tools/comfy-tool-models',
    run: comfyToolModelsCase,
  },
]
