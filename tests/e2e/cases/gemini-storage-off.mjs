import { captureDpr2, gotoTab, openApp, setView, waitBodyText } from '../lib/dom.mjs'
import { seedStorageOffVideo } from '../lib/server.mjs'

const STORAGE_OFF_RAW =
  'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin'
const STORAGE_OFF_TITLE = 'Google rejected the request (project storage is off)'
const WAIT_MS = 20_000

async function clickDetails(driver, recordId) {
  const clicked = await driver.evaluate(`(() => {
    const tile = document.querySelector('#history-item-${recordId}')
    if (tile === null) return false
    const button = [...tile.querySelectorAll('button')].find((node) => {
      return node.innerText.trim() === 'Details'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No Details button on the failed Gemini card')
  }
}

async function geminiStorageOffError(context) {
  const { driver, server, width, height } = context
  const record = await seedStorageOffVideo(server, `e2e omni storage off ${String(Date.now())}`)

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await waitBodyText(driver, STORAGE_OFF_TITLE)
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${record.id}')`,
    WAIT_MS,
    'the failed Gemini card',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `gemini-storage-off-card-${String(width)}`,
  })
  await clickDetails(driver, record.id)
  await driver.waitFor(
    `[...document.querySelectorAll('pre')].some((node) => node.textContent.includes(${JSON.stringify(STORAGE_OFF_RAW)}))`,
    WAIT_MS,
    'the raw storage-off text under Details',
  )
  await captureDpr2({
    driver,
    width,
    height,
    name: `gemini-storage-off-details-${String(width)}`,
  })
  await driver.pressKey('Escape')
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/presets/video/gemini/**',
  'src/features/shared/ErrorDetailsPopover.tsx',
  'src/features/history/status/**',
  'src/server/providers/mock/provider.ts',
]

export const geminiStorageOffCases = [
  {
    name: 'gemini/storage-off-error',
    run: geminiStorageOffError,
  },
]
