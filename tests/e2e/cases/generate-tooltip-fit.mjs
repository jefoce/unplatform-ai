import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const ACTION = '[data-landmark="generate-action"]'

/**
 * The Generate reason opens above the action and stays inside the viewport,
 * including the bar pinned to the bottom of the window.
 */
async function generateTooltipFitCase(context) {
  const { driver, width, height } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(ACTION)})`,
    WAIT_MS,
    'the Generate action',
  )
  const point = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(ACTION)})].find((element) => {
      return element.getClientRects().length > 0 && element.closest('[inert]') === null
    })
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('The visible Generate action is missing')
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 1`,
    WAIT_MS,
    'the Generate reason tooltip',
  )

  const fit = await driver.evaluate(`(() => {
    const tip = document.querySelector('[role="tooltip"]').getBoundingClientRect()
    const action = [...document.querySelectorAll(${JSON.stringify(ACTION)})].find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    }).getBoundingClientRect()
    return {
      top: tip.top,
      left: tip.left,
      right: tip.right,
      bottom: tip.bottom,
      actionTop: action.top,
      width: window.innerWidth,
      height: window.innerHeight,
    }
  })()`)

  if (fit.top < 0 || fit.left < 0 || fit.right > fit.width || fit.bottom > fit.height) {
    throw new Error(
      `The Generate tooltip is clipped at ${String(width)}x${String(height)}: ${JSON.stringify(fit)}`,
    )
  }

  if (fit.bottom > fit.actionTop + 1) {
    throw new Error(`The Generate tooltip is not above the action: ${JSON.stringify(fit)}`)
  }

  console.log(
    `# generate tooltip ${String(width)}x${String(height)} ${JSON.stringify(fit)} ${await driver.captureScreenshot(`generate-tooltip-${String(width)}`)}`,
  )
}

export const widths = [1440, 2560]

export const generateTooltipFitCases = [
  {
    name: 'generate/tooltip-fit',
    run: generateTooltipFitCase,
  },
]
