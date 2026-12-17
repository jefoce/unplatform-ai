import { gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

function promptTopExpression() {
  return `(() => {
    const editor = document.querySelector('[data-generator-panel] [data-prompt-editor]')
    if (editor === null) return null
    const rect = editor.getBoundingClientRect()
    return { top: rect.top, bottom: rect.bottom, height: rect.height }
  })()`
}

async function waitForPrompt(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel] [data-prompt-editor]')`,
    15_000,
    'the generator prompt',
  )
}

async function panelTabsCase(context) {
  const { driver, width } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await gotoTab(driver, 'Video')
  await waitForPrompt(driver)

  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel] [aria-label="Start frame"]')`,
    10_000,
    'the frames tab',
  )

  const frames = await driver.evaluate(promptTopExpression())

  await driver.clickText('References')
  await driver.waitFor(`window.__e2e.exists('[data-references-box]')`, 10_000, 'the references tab')

  const references = await driver.evaluate(promptTopExpression())

  // Frames and References only share the empty height. A filled box with two or more rows grows the panel.
  const emptyBoxHeight = await driver.evaluate(`(() => {
    const box = document.querySelector('[data-references-box]')
    return box === null ? null : box.getBoundingClientRect().height
  })()`)

  if (emptyBoxHeight === null || Math.abs(emptyBoxHeight - 144) > 1) {
    throw new Error(`Empty references box is ${String(emptyBoxHeight)} px, expected 144`)
  }

  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel] [aria-label="Start frame"]')`,
    10_000,
    'the frames tab again',
  )

  const framesAgain = await driver.evaluate(promptTopExpression())

  if (frames === null || references === null || framesAgain === null) {
    throw new Error('No prompt box')
  }

  const tops = [frames.top, references.top, framesAgain.top]

  if (tops.some((top) => Math.abs(top - frames.top) > 0.01)) {
    throw new Error(`Prompt top moved ${JSON.stringify({ frames, references, framesAgain })}`)
  }

  console.log(`# panel prompt top ${String(width)} ${tops.map((top) => top.toFixed(2)).join(' ')}`)
  console.log(`# screenshot ${await driver.captureScreenshot(`panel-tabs-${String(width)}`)}`)
}

export const widths = [1440, 2560]

export const globs = ['src/features/generator/**']

export const panelTabCases = [
  {
    name: 'panel/tabs-height',
    run: panelTabsCase,
  },
]
