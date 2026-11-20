import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const SIZE = '[aria-label="Brush size"]'

const UNDO_MODIFIERS = process.platform === 'darwin' ? 4 : 2
const REDO_MODIFIERS = UNDO_MODIFIERS | 8

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function signatureOf() {
  return `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`
}

function sizeOf() {
  return `Number(document.querySelector(${JSON.stringify(SIZE)})?.getAttribute('aria-valuenow') ?? 0)`
}

async function pressModified(driver, modifiers) {
  const key = {
    key: 'z',
    code: 'KeyZ',
    windowsVirtualKeyCode: 90,
    nativeVirtualKeyCode: 90,
  }

  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyDown', modifiers })
  await driver.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp', modifiers })
}

async function openMaskMenu(driver) {
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the more menu')

  const tagged = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Edit')
    if (item === undefined) return false
    item.dataset.e2eSubmenu = 'edit'
    return true
  })()`)

  if (!tagged) {
    throw new Error('The more menu has no Edit submenu')
  }

  await driver.hover('[data-e2e-submenu="edit"]')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask…')`,
    WAIT_MS,
    'the Edit submenu mask item',
  )

  const taggedMask = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Mask…')
    if (item === undefined) return false
    item.dataset.e2eMaskItem = 'true'
    return true
  })()`)

  if (!taggedMask) {
    throw new Error('The Edit submenu has no mask item')
  }

  await driver.mouseClick('[data-e2e-mask-item="true"]')

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
}

async function openMaskEditor(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e mask ${String(width)} ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(tile)})`,
    WAIT_MS,
    'the seeded image tile',
  )

  await driver.mouseClick(`${tile} [aria-label="More actions"]`)
  await openMaskMenu(driver)

  return { record, output, tile }
}

async function paintStroke(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.25

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 12; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 12,
      y: startY,
      button: 'left',
      buttons: 1,
    })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function segmentClick(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const x = rect.x + rect.width * 0.55
  const y = rect.y + rect.height * 0.45

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function waitSignature(driver, expected, message) {
  await driver.waitFor(`${signatureOf()} === ${JSON.stringify(expected)}`, WAIT_MS, message)
}

async function maskCase(context) {
  const { driver, server, width } = context
  const { record, tile } = await openMaskEditor(context)

  try {
    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') !== 'empty'`,
      WAIT_MS,
      'the mask buffer',
    )

    const renderer = await driver.evaluate(
      `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskRenderer ?? null`,
    )

    if (renderer !== 'worker') {
      throw new Error(
        `The mask renderer is ${String(renderer)}, expected the OffscreenCanvas worker`,
      )
    }

    const sameSize = await driver.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(MASK_EDITOR)})
      const mask = root?.closest('[role="dialog"]')?.getBoundingClientRect()
      const viewer = [...document.querySelectorAll('[role="dialog"]')].find((node) => !node.contains(root))?.getBoundingClientRect()
      if (mask === undefined || viewer === undefined) return null
      return { mask: { width: mask.width, height: mask.height }, viewer: { width: viewer.width, height: viewer.height } }
    })()`)

    if (sameSize === null) {
      throw new Error('The preview and mask dialogs are not both present')
    }

    if (
      Math.abs(sameSize.mask.width - sameSize.viewer.width) > 2 ||
      Math.abs(sameSize.mask.height - sameSize.viewer.height) > 2
    ) {
      throw new Error(`The mask stage differs from the preview: ${JSON.stringify(sameSize)}`)
    }

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-version-strip]')`,
      WAIT_MS,
      'the mask version strip',
    )

    const actions = await driver.evaluate(
      `document.querySelector('[data-mask-actions]')?.innerText ?? ''`,
    )

    if (
      !actions.includes('Cancel') ||
      !actions.includes('Cut out') ||
      !actions.includes('Export mask')
    ) {
      throw new Error(`The mask action bar is ${JSON.stringify(actions)}`)
    }

    const initial = await driver.evaluate(signatureOf())
    const initialSize = await driver.evaluate(sizeOf())

    await driver.clickText('Segment')
    await segmentClick(driver)
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(initial)}`,
      WAIT_MS,
      'the mock segment result',
    )

    const segmented = await driver.evaluate(signatureOf())

    await driver.clickText('Brush')
    await paintStroke(driver)
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(segmented)}`,
      WAIT_MS,
      'the painted mask overlay',
    )

    const painted = await driver.evaluate(signatureOf())

    await driver.pressKey('i', 'KeyI')
    await driver.waitFor(
      `${signatureOf()} !== ${JSON.stringify(painted)}`,
      WAIT_MS,
      'the inverted mask',
    )

    const inverted = await driver.evaluate(signatureOf())

    await pressModified(driver, UNDO_MODIFIERS)
    await waitSignature(driver, painted, 'the first undo to return to the painted mask')

    await pressModified(driver, UNDO_MODIFIERS)
    await waitSignature(driver, initial, 'the second undo to clear the painted mask')

    await pressModified(driver, REDO_MODIFIERS)
    await waitSignature(driver, painted, 'redo to restore the painted mask')

    await driver.pressKey(']', 'BracketRight')
    await driver.waitFor(
      `${sizeOf()} > ${String(initialSize)}`,
      WAIT_MS,
      'the brush size key to grow the brush',
    )

    const grownSize = await driver.evaluate(sizeOf())

    await driver.clickText('Cut out')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after save',
    )

    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(`${tile} [data-edit-badge]`)})?.innerText.trim() ?? '') === '2'`,
      WAIT_MS,
      'the two-version badge',
    )

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (cover === undefined || !cover.hasAlpha || cover.label !== 'Cut out') {
      throw new Error(`The mask cover is ${JSON.stringify(cover)}`)
    }

    const imageRecord = await server.api(`/api/images/${record.id}`)

    if (imageRecord.edits?.count !== 2 || imageRecord.edits?.hasAlpha !== true) {
      throw new Error(`The mask summary is ${JSON.stringify(imageRecord.edits)}`)
    }

    await driver.pressKey('Escape')
    await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')

    await driver.mouseClick(`${tile} [aria-label="More actions"]`)
    await openMaskMenu(driver)

    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Run with: Mock Inpaint"]')`,
      WAIT_MS,
      'the mock mask model',
    )

    await driver.typeInto('[aria-label="Mask run prompt"]', 'blue scarf')
    await driver.clickText('Run')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after Run with',
    )
    await driver.waitFor(
      `(document.querySelector(${JSON.stringify(`${tile} [data-edit-badge]`)})?.innerText.trim() ?? '') === '3'`,
      WAIT_MS,
      'the three-version badge',
    )

    const runStack = await server.api(`/api/edits/${record.id}`)
    const runCover = runStack.versions.find((entry) => {
      return entry.id === runStack.coverId
    })

    if (runCover === undefined || runCover.label !== 'Run with') {
      throw new Error(`The run cover is ${JSON.stringify(runCover)}`)
    }

    const runImages = await server.api(`/api/images/${record.id}`)

    if (runImages.edits?.count !== 3) {
      throw new Error(`The run summary is ${JSON.stringify(runImages.edits)}`)
    }

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the viewer to close after run',
    )

    await driver.mouseClick(`${tile} [aria-label="More actions"]`)
    await openMaskMenu(driver)

    const versionsBefore = runStack.versions.length

    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to cancel on Escape',
    )

    const afterStack = await server.api(`/api/edits/${record.id}`)

    if (afterStack.versions.length !== versionsBefore) {
      throw new Error(`Escape created a version: ${String(afterStack.versions.length)}`)
    }

    console.log(
      `mask ${String(width)}: renderer ${String(renderer)}, stage ${String(sameSize.mask.width)}x${String(sameSize.mask.height)}, ` +
        `size ${String(initialSize)}->${String(grownSize)}, painted ${painted}, inverted ${inverted}, badge 3, cut out alpha cover, mock run cover`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const maskCases = [
  {
    name: 'tools/mask',
    run: maskCase,
  },
]
