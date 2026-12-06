import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { openCleanUp, paint, seedStack, tileOf } from './clean-up.mjs'

const WAIT_MS = 30_000
const ERROR_TEXT =
  'This clean up preview failed on purpose so the long message has to ellipsize inside one fixed-height row'
const LAYOUT_TOLERANCE_PX = 0.5
const ROW_TOLERANCE_PX = 2

async function barMetrics(driver) {
  const metrics = await driver.evaluate(`(() => {
    const bar = document.querySelector('[data-mask-actions]')
    const toolbar = document.querySelector('[data-mask-toolbar]')
    if (bar === null || toolbar === null) return null
    const barRect = bar.getBoundingClientRect()
    const toolbarRect = toolbar.getBoundingClientRect()
    return { barHeight: barRect.height, barTop: barRect.top, toolbarTop: toolbarRect.top }
  })()`)

  if (metrics === null) {
    throw new Error('The tool footer or toolbar is missing')
  }

  return metrics
}

async function failPreview(driver) {
  await driver.evaluate(`(() => {
    const realFetch = window.fetch
    window.__e2eRealFetch = realFetch
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url
      if (url.includes('/api/tools/clean-up/preview')) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: ${JSON.stringify(ERROR_TEXT)} }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          }),
        )
      }
      return realFetch(input, init)
    }
  })()`)
}

async function restoreFetch(driver) {
  await driver.evaluate(`(() => {
    if (window.__e2eRealFetch) window.fetch = window.__e2eRealFetch
    delete window.__e2eRealFetch
  })()`)
}

async function errorRow(driver) {
  const row = await driver.evaluate(`(() => {
    const error = document.querySelector('[data-mask-actions] [data-tool-error]')
    const engine = document.querySelector('[data-clean-up-engine]')
    if (error === null || engine === null) return null
    const errorRect = error.getBoundingClientRect()
    const engineRect = engine.getBoundingClientRect()
    return {
      text: error.textContent ?? '',
      errorCenter: errorRect.top + errorRect.height / 2,
      engineCenter: engineRect.top + engineRect.height / 2,
    }
  })()`)

  if (row === null) {
    throw new Error('The inline error is not on the tool footer row')
  }

  return row
}

async function inlineErrorCase(context) {
  const { driver, server } = context
  const seeded = await seedStack(server)
  const tile = tileOf(seeded.output.id)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.historyView, STORAGE_KEYS.imageView])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(`window.__e2e.exists('${tile}')`, WAIT_MS, 'the seeded image tile')

    await openCleanUp(context)

    const before = await barMetrics(driver)

    await failPreview(driver)
    await paint(driver)

    await driver.waitFor(
      `document.querySelector('[data-mask-actions] [data-tool-error]') !== null`,
      WAIT_MS,
      'the inline clean up error',
    )

    const after = await barMetrics(driver)
    const row = await errorRow(driver)

    if (row.text !== ERROR_TEXT) {
      throw new Error(`The inline error text is ${JSON.stringify(row.text)}`)
    }

    const barDrift = Math.abs(after.barHeight - before.barHeight)

    if (barDrift > LAYOUT_TOLERANCE_PX) {
      throw new Error(
        `The footer height moved by ${String(barDrift)} px: ${JSON.stringify({ before, after })}`,
      )
    }

    const toolbarDrift = Math.max(
      Math.abs(after.toolbarTop - before.toolbarTop),
      Math.abs(after.barTop - before.barTop),
    )

    if (toolbarDrift > LAYOUT_TOLERANCE_PX) {
      throw new Error(
        `The toolbar moved by ${String(toolbarDrift)} px: ${JSON.stringify({ before, after })}`,
      )
    }

    const rowDrift = Math.abs(row.errorCenter - row.engineCenter)

    if (rowDrift > ROW_TOLERANCE_PX) {
      throw new Error(
        `The error is ${String(rowDrift)} px off the engine row: ${JSON.stringify(row)}`,
      )
    }

    await driver.captureScreenshot('D8-tool-inline-error')

    console.log(`# tool error layout ${JSON.stringify({ before, after })}`)
  } finally {
    await restoreFetch(driver).catch(() => null)
    await server.api(`/api/images/${seeded.record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/shared/**']

export const inlineErrorCases = [
  {
    name: 'tools/inline-error-row',
    run: inlineErrorCase,
  },
]
