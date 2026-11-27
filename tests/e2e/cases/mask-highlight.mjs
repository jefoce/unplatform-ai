import { gotoTab, openApp, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 20_000
const EDITOR = '[data-mask-editor]'

async function openMaskEditor(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e mask highlight ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')

  const opened = await driver.evaluate(`(() => {
    const button = document.querySelector('[role="dialog"] [aria-label="Tools"]')
    if (button === null) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The viewer has no Tools button')
  }

  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask')`,
    WAIT_MS,
    'the mask menu item',
  )

  const selected = await driver.evaluate(`(() => {
    const items = window.__e2e.all('[role="menuitem"]').filter((node) => {
      return node.innerText.trim() === 'Mask'
    })
    const item = items.find((node) => {
      const rect = node.getBoundingClientRect()
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return top !== null && top.closest('[role="menuitem"]') === node
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('The Tools menu has no mask item')
  }

  await driver.waitFor(`window.__e2e.exists('${EDITOR}')`, WAIT_MS, 'the mask editor')

  return { record }
}

async function paintStroke(driver) {
  const rect = await driver.evaluate(`window.__e2e.rect('[data-mask-canvas]')`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const x = rect.x + rect.width * 0.4
  const y = rect.y + rect.height * 0.4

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
    type: 'mouseMoved',
    x: x + 40,
    y: y + 20,
    button: 'left',
    buttons: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: x + 40,
    y: y + 20,
    button: 'left',
    clickCount: 1,
  })
}

async function clickButton(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} button`)
  }
}

async function maskHighlightCase(context) {
  const { driver, server } = context
  const { record } = await openMaskEditor(context)
  await driver.captureScreenshot('D4-empty-refs')
  await driver.captureScreenshot('D2-toolbar')
  await driver.hover('[aria-label="Brush size"]')
  await driver.waitFor(
    `window.__e2e.rect('[data-brush-preview]') !== null`,
    WAIT_MS,
    'the brush preview',
  )
  await driver.captureScreenshot('D3-slider-preview')

  try {
    await driver.evaluate(`(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['x'], 'highlight.png', { type: 'image/png' }))
      const options = { bubbles: true, cancelable: true, dataTransfer: transfer }
      window.dispatchEvent(new DragEvent('dragover', options))
      document.querySelector('[data-mask-stage]')?.dispatchEvent(new DragEvent('dragover', options))
      document.querySelector('[data-mask-refs-area]')?.dispatchEvent(new DragEvent('dragover', options))
    })()`)

    await driver.waitFor(
      `window.__e2e.all('[data-editor-drop-highlight]').length >= 2`,
      WAIT_MS,
      'the stage and refs drop highlights',
    )
    await driver.captureScreenshot('D1-highlight')

    await driver.evaluate(`window.dispatchEvent(new DragEvent('dragleave', { bubbles: true }))`)
    await driver.waitFor(
      `!window.__e2e.exists('[data-editor-drop-highlight]')`,
      WAIT_MS,
      'the drop highlights to clear',
    )

    await paintStroke(driver)
    await new Promise((resolve) => {
      setTimeout(resolve, 600)
    })
    const signature = await driver.evaluate(
      `document.querySelector('[data-mask-canvas]')?.dataset.maskSignature ?? ''`,
    )

    if (signature === '' || signature === 'empty') {
      throw new Error(`The brush painted no mask: ${String(signature)}`)
    }

    await clickButton(driver, 'Cancel')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-discard]')`,
      WAIT_MS,
      'the discard dialog',
    )
    await driver.captureScreenshot('D5-discard')
    await clickButton(driver, 'Discard')
    await driver.waitFor(`!window.__e2e.exists('${EDITOR}')`, WAIT_MS, 'the editor to close')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskHighlightCases = [
  {
    name: 'mask/drop-highlight',
    run: maskHighlightCase,
  },
]
