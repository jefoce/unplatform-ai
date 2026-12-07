import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const POLL_MS = 150
const MASK_EDITOR = '[data-mask-editor]'
const MASK_CANVAS = '[data-mask-canvas] canvas[aria-label="Mask canvas"]'
const TOOLS_BUTTON = '[role="dialog"] [aria-label="Tools"]'
const TERMINAL_STATUSES = ['completed', 'failed', 'cancelled']

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function outputOf(record) {
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  return output
}

/**
 * Version count, with a 404 edit stack read as zero versions.
 */
async function versionCount(server, recordId) {
  try {
    const stack = await server.api(`/api/edits/${recordId}`)
    return Array.isArray(stack?.versions) ? stack.versions.length : 0
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)

    if (text.includes(' 404 ')) {
      return 0
    }

    throw error
  }
}

async function assertUnchanged(server, recordId, before, label) {
  const after = await versionCount(server, recordId)

  if (after !== before) {
    throw new Error(`${label}: Escape created a version ${String(before)} -> ${String(after)}`)
  }

  return after
}

/**
 * Opens the viewer dialog for a tile and waits for its stage Tools pill.
 */
async function openStage(driver, tile) {
  const hasStage = await driver.evaluate(
    `window.__e2e.exists('[role="dialog"] [aria-label="Tools"]')`,
  )

  if (hasStage) {
    return
  }

  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="Tools"]')`,
    WAIT_MS,
    'the stage Tools pill',
  )
}

async function openToolsMenu(driver, tile) {
  await openStage(driver, tile)
  await driver.click(TOOLS_BUTTON)
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
}

async function clickToolItem(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The Tools menu has no enabled ${label} item`)
  }
}

async function clickMattingItem(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-tools-menu] [data-tools-entry="matting"]:not([disabled])')`,
    WAIT_MS,
    'the Remove background entry',
  )
  await driver.click('[data-tools-menu] [data-tools-entry="matting"]')
}

/**
 * Escape on a modal editor, discarding the painted changes it asks about.
 */
async function escapeEditor(driver, editor) {
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(editor)}) || window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing')`,
    WAIT_MS,
    'the discard dialog or a closed editor',
  )

  const isDiscardAsked = await driver.evaluate(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing')`,
  )

  if (isDiscardAsked) {
    await driver.clickText('Discard')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(editor)})`,
    WAIT_MS,
    'the closed editor',
  )
}

/**
 * Escape on a tool popover and wait for it to close.
 */
async function escapePopover(driver, popover) {
  await driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(`${popover} [data-tool-cancel]`)})
    if (node instanceof HTMLElement) node.focus()
  })()`)
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(popover)})`,
    WAIT_MS,
    'the closed tool popover',
  )
}

async function paintStroke(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(MASK_CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.2

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 8; step += 1) {
    const x = startX + ((endX - startX) * step) / 8

    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x,
      y: startY + Math.sin(step / 8) * rect.height * 0.04,
      button: 'left',
      buttons: 1,
    })
    await sleep(10)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await sleep(200)
}

async function pickUpscaleTarget(driver) {
  const picked = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((entry) => entry.innerText.trim().startsWith('2x'))
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!picked) {
    throw new Error('The 2x upscale target is missing')
  }
}

async function pickMattingEdge(driver) {
  const picked = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll('[data-matting-popover] [role="radio"]')].find((entry) => entry.innerText.includes('Hard edge'))
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!picked) {
    throw new Error('The hard edge matting option is missing')
  }
}

/**
 * Waits until no tool run for the record is active on the server.
 */
async function waitNoActiveRun(server, recordId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const tools = await server.api('/api/tools')
    const active = tools.filter((tool) => {
      const sourceRecordId = tool.source?.recordId
      return sourceRecordId === recordId && !TERMINAL_STATUSES.includes(tool.status)
    })

    if (active.length === 0) {
      return
    }

    await sleep(POLL_MS)
  }

  throw new Error(`A tool run for ${recordId} never stopped`)
}

async function seedStage(context, prompt) {
  const { driver, server } = context
  const record = await seedImage(server, prompt)
  const output = outputOf(record)
  const tile = tileOf(output.id)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the seeded image')

  return { record, tile }
}

async function maskCase(context) {
  const { driver, server, width } = context
  const { record, tile } = await seedStage(context, `e2e escape mask ${String(Date.now())}`)

  try {
    const before = await versionCount(server, record.id)

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor',
    )
    await escapeEditor(driver, MASK_EDITOR)
    const openCount = await assertUnchanged(server, record.id, before, 'mask open')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_CANVAS)})`,
      WAIT_MS,
      'the mask canvas',
    )
    await paintStroke(driver)
    await escapeEditor(driver, MASK_EDITOR)
    const paintedCount = await assertUnchanged(server, record.id, before, 'mask painted')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_CANVAS)})`,
      WAIT_MS,
      'the mask canvas',
    )
    await paintStroke(driver)
    await driver.click(`${MASK_EDITOR} [data-demo-apply="mask"]`)
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close while applying',
    )
    await sleep(300)
    const runningCount = await assertUnchanged(server, record.id, before, 'mask applying')

    console.log(
      `escape mask ${String(width)}: versions open ${String(openCount)} painted ${String(paintedCount)} applying ${String(runningCount)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function cleanUpCase(context) {
  const { driver, server, width } = context
  const { record, tile } = await seedStage(context, `e2e escape clean up ${String(Date.now())}`)

  try {
    const before = await versionCount(server, record.id)

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Clean up')
    await driver.waitFor(
      `window.__e2e.exists('[data-clean-up-submit]')`,
      WAIT_MS,
      'the clean up editor',
    )
    await escapeEditor(driver, MASK_EDITOR)
    const openCount = await assertUnchanged(server, record.id, before, 'clean up open')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Clean up')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_CANVAS)})`,
      WAIT_MS,
      'the clean up canvas',
    )
    await paintStroke(driver)
    await escapeEditor(driver, MASK_EDITOR)
    const paintedCount = await assertUnchanged(server, record.id, before, 'clean up painted')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Clean up')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_CANVAS)})`,
      WAIT_MS,
      'the clean up canvas',
    )
    await paintStroke(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-clean-up-submit]:not([disabled])')`,
      WAIT_MS,
      'the clean up preview',
    )
    await driver.click('[data-clean-up-submit]')
    await driver.waitFor(
      `window.__e2e.exists('[data-clean-up-submit][disabled]')`,
      WAIT_MS,
      'the applying clean up',
    )
    // Let the apply reach the server so Escape aborts a live request.
    await sleep(300)
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the clean up editor to close while applying',
    )
    await sleep(500)
    const runningCount = await assertUnchanged(server, record.id, before, 'clean up applying')

    console.log(
      `escape clean-up ${String(width)}: versions open ${String(openCount)} painted ${String(paintedCount)} applying ${String(runningCount)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function upscaleCase(context) {
  const { driver, server, width } = context
  const { record, tile } = await seedStage(context, `e2e escape upscale ${String(Date.now())}`)

  try {
    const before = await versionCount(server, record.id)

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover',
    )
    await escapePopover(driver, '[data-upscale-popover]')
    const openCount = await assertUnchanged(server, record.id, before, 'upscale open')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover',
    )
    await pickUpscaleTarget(driver)
    await escapePopover(driver, '[data-upscale-popover]')
    const optionsCount = await assertUnchanged(server, record.id, before, 'upscale options')

    await openToolsMenu(driver, tile)
    await clickToolItem(driver, 'Upscale')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the upscale popover',
    )
    await pickUpscaleTarget(driver)
    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `window.__e2e.exists('[data-edit-run]')`,
      WAIT_MS,
      'the running upscale row',
    )
    await sleep(200)
    await escapePopover(driver, '[data-upscale-popover]')
    await waitNoActiveRun(server, record.id)
    const runningCount = await assertUnchanged(server, record.id, before, 'upscale running')

    console.log(
      `escape upscale ${String(width)}: versions open ${String(openCount)} options ${String(optionsCount)} running ${String(runningCount)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function mattingCase(context) {
  const { driver, server, width } = context
  const { record, tile } = await seedStage(context, `e2e escape matting ${String(Date.now())}`)

  try {
    const before = await versionCount(server, record.id)

    await openToolsMenu(driver, tile)
    await clickMattingItem(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the matting popover',
    )
    await escapePopover(driver, '[data-matting-popover]')
    const openCount = await assertUnchanged(server, record.id, before, 'matting open')

    await openToolsMenu(driver, tile)
    await clickMattingItem(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the matting popover',
    )
    await pickMattingEdge(driver)
    await escapePopover(driver, '[data-matting-popover]')
    const optionsCount = await assertUnchanged(server, record.id, before, 'matting options')

    await openToolsMenu(driver, tile)
    await clickMattingItem(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-matting-popover]')`,
      WAIT_MS,
      'the matting popover',
    )
    await pickMattingEdge(driver)
    await driver.click('[data-matting-popover] [data-matting-run]')
    await driver.waitFor(
      `window.__e2e.exists('[data-edit-run]')`,
      WAIT_MS,
      'the running matting row',
    )
    await escapePopover(driver, '[data-matting-popover]')
    await waitNoActiveRun(server, record.id)
    const runningCount = await assertUnchanged(server, record.id, before, 'matting running')

    console.log(
      `escape matting ${String(width)}: versions open ${String(openCount)} options ${String(optionsCount)} running ${String(runningCount)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const toolEscapeCases = [
  {
    name: 'tools/escape-mask',
    run: maskCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000' },
  },
  {
    name: 'tools/escape-clean-up',
    run: cleanUpCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000', E2E_CLEAN_UP_APPLY_HOLD_MS: '4000' },
  },
  {
    name: 'tools/escape-upscale',
    run: upscaleCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000', UPSCALE_MOCK: '1' },
  },
  {
    name: 'tools/escape-matting',
    run: mattingCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '8000' },
  },
]
