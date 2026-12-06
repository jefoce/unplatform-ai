import {
  clearDpr,
  doubleClick,
  doubleClickAt,
  gotoTab,
  openApp,
  readSelection,
  setDpr,
  setView,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 20_000
const GENERATE_BUTTON = '[data-landmark="generate-action"] button'
const HISTORY_TOOLBAR = '[data-history-controls] button'

function tileOf(id) {
  return `#history-item-${id}`
}

async function shoot(driver, name) {
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
}

async function assertNothingSelected(driver, label, selector) {
  await doubleClick(driver, selector)

  const selected = await readSelection(driver)

  if (selected !== '') {
    throw new Error(`Double click on ${label} selected text: ${JSON.stringify(selected)}`)
  }
}

async function dragSelectCard(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No card to drag: ${selector}`)
  }

  const startX = rect.x + rect.width * 0.25
  const endX = rect.x + rect.width * 0.75
  const y = rect.y + rect.height / 2

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: endX,
    y,
    button: 'left',
    buttons: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y,
    button: 'left',
    clickCount: 1,
  })
}

async function promptTextRect(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector('[data-details-prompt]')
    if (node === null) return null
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
    const text = walker.nextNode()
    if (text === null) return null
    const range = document.createRange()
    range.selectNodeContents(text)
    const rect = range.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

async function appNotSelectable(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e selection ${String(Date.now())}`)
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
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await assertNothingSelected(driver, 'the Generate button', GENERATE_BUTTON)
    await assertNothingSelected(driver, 'the history toolbar', HISTORY_TOOLBAR)

    await setDpr(driver, 2)
    await shoot(driver, 'text-selection-none')

    await dragSelectCard(driver, tileOf(output.id))

    const dragged = await readSelection(driver)

    if (dragged !== '') {
      throw new Error(`Dragging on the card selected text: ${JSON.stringify(dragged)}`)
    }

    await clearDpr(driver)

    console.log('selection/ui: button, toolbar and card keep the document selection empty')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function detailsPromptSelectable(context) {
  const { driver, server } = context
  const prompt = `selectable prompt ${String(Date.now())}`
  const record = await seedImage(server, prompt)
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
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(output.id))})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tileOf(output.id)} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[data-details-prompt]')`,
      WAIT_MS,
      'the details prompt',
    )

    const rect = await promptTextRect(driver)

    if (rect === null) {
      throw new Error('The details prompt has no text to select')
    }

    await setDpr(driver, 2)
    await doubleClickAt(driver, rect.x + 4, rect.y + rect.height / 2)

    const selected = await readSelection(driver)

    if (selected === '') {
      throw new Error('Double clicking the details prompt selected nothing')
    }

    await shoot(driver, 'text-selection-prompt')
    await clearDpr(driver)

    console.log(`selection/details-prompt: double click selected ${JSON.stringify(selected)}`)
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const globs = [
  'src/app/layout.tsx',
  'src/features/generator/prompt/PromptField.tsx',
  'src/features/history/details/DetailsPrompt.tsx',
  'src/ui/form/Input.tsx',
]

export const textSelectionCases = [
  {
    name: 'selection/ui-not-selectable',
    run: appNotSelectable,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'selection/details-prompt-selectable',
    run: detailsPromptSelectable,
    needsSeed: false,
    fresh: true,
  },
]
