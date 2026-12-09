import { gotoTab, openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000

async function selectKlein(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('Klein'))`,
    WAIT_MS,
    'the Klein model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('Klein'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No Klein model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function select768(driver) {
  await driver.evaluate(`(() => {
    const chip = window.__e2e.all('button').find((node) => node.innerText.trim() === 'Resolution')
    if (chip !== undefined) chip.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"], [role="option"]').some((node) => node.innerText.trim().startsWith('768'))`,
    WAIT_MS,
    'the 768 resolution option',
  )

  const selected = await driver.evaluate(`(() => {
    const option = window.__e2e.all('[role="menuitem"], [role="option"]').find((node) => node.innerText.trim().startsWith('768'))
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No 768 resolution option')
  }
}

async function kleinSubCentCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectKlein(driver)
  await select768(driver)

  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar]')?.innerText.includes('$0.008') === true`,
    WAIT_MS,
    'the 768 sub-cent price on the image prompt bar',
  )

  const text = await driver.evaluate(`document.querySelector('[data-image-prompt-bar]').innerText`)

  if (text.includes('$0.00 ')) {
    throw new Error(`The 768 price rounded away: ${text}`)
  }
}

export const widths = [1440]

export const globs = ['src/core/pricing/**', 'src/features/image-generator/**']

export const priceDisplayCases = [
  {
    name: 'pricing/klein-768-sub-cent',
    run: kleinSubCentCase,
    needsSeed: false,
  },
]
