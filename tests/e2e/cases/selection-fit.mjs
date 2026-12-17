import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

async function selectImages(driver, prompts) {
  const clicked = await driver.evaluate(`(() => {
    const prompts = ${JSON.stringify(prompts)}
    let count = 0
    for (const prompt of prompts) {
      const box = window.__e2e.all('[role="checkbox"]').find((node) => (node.getAttribute('aria-label') ?? '').includes(prompt))
      if (box === undefined) continue
      box.click()
      count += 1
    }
    return count
  })()`)

  if (clicked !== prompts.length) {
    throw new Error(`Selected ${String(clicked)} of ${String(prompts.length)} records`)
  }
}

async function measureToolbar(driver) {
  return driver.evaluate(`(() => {
    const toolbar = document.querySelector('[role="toolbar"]')
    const feed = [...document.querySelectorAll('[data-landmark="feed-scroll"]')].find((node) => {
      return node.getClientRects().length > 0
    })
    if (toolbar === null || feed === undefined) return null
    const tb = toolbar.getBoundingClientRect()
    const fb = feed.getBoundingClientRect()
    const labels = [...toolbar.querySelectorAll('button, span')].filter((node) => {
      // Skip layout wrappers around a button. Only elements holding text can wrap.
      const hasText = [...node.childNodes].some((child) => {
        return child.nodeType === Node.TEXT_NODE && child.textContent.trim() !== ''
      })
      return hasText && node.innerText.trim() !== ''
    })
    const wrapping = labels.filter((node) => {
      return getComputedStyle(node).whiteSpace !== 'nowrap'
    }).map((node) => node.innerText.trim())
    return {
      left: tb.left,
      right: tb.right,
      feedLeft: fb.left,
      feedRight: fb.right,
      wrapping,
      scrollWidth: toolbar.scrollWidth,
      clientWidth: toolbar.clientWidth,
    }
  })()`)
}

async function toolbarFitCase(context) {
  const { driver, server } = context
  const stamp = String(Date.now())
  const first = await seedImage(server, `e2e toolbar one ${stamp}`)
  const second = await seedImage(server, `e2e toolbar two ${stamp}`)

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${first.outputs[0].id}')`,
    WAIT_MS,
    'the first toolbar image',
  )
  await selectImages(driver, [first.input.prompt, second.input.prompt])
  await driver.waitFor(
    `document.querySelector('[role="toolbar"]')?.getAttribute('inert') !== ''`,
    WAIT_MS,
    'the selection toolbar',
  )

  const result = await measureToolbar(driver)

  if (result === null) {
    throw new Error('The selection toolbar is missing')
  }

  if (result.wrapping.length > 0) {
    throw new Error(`Selection labels wrap: ${result.wrapping.join(', ')}`)
  }

  if (result.left < result.feedLeft - 2 || result.right > result.feedRight + 2) {
    throw new Error(
      `Selection toolbar leaves the history area: ${JSON.stringify({
        left: Math.round(result.left),
        right: Math.round(result.right),
        feedLeft: Math.round(result.feedLeft),
        feedRight: Math.round(result.feedRight),
      })}`,
    )
  }

  await driver.captureScreenshot(`selection-fit-${String(context.width)}`)
}

export const widths = [1024, 1440, 2560]

export const globs = ['src/features/history/selection/**']

export const selectionFitCases = [
  {
    name: 'selection/toolbar-fit',
    run: toolbarFitCase,
  },
]
