import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(id) {
  return `#history-item-${id}`
}

async function openBlur(driver) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Blur background')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Blur background menu item is not usable')
  }

  await driver.waitFor(`window.__e2e.exists('[data-blur-panel]')`, WAIT_MS, 'the Blur panel')
}

async function blurCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e blur ${String(Date.now())}`)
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
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await openBlur(driver)

    const panel = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-blur-panel]')
      if (root === null) return null
      const slider = root.querySelector('[role="slider"]')
      const button = [...root.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Apply')
      return {
        value: slider === null ? null : slider.getAttribute('aria-valuenow'),
        hasPrimary: button !== undefined,
      }
    })()`)

    if (panel === null || panel.value !== '40' || !panel.hasPrimary) {
      throw new Error(`The Blur panel is wrong: ${JSON.stringify(panel)}`)
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function nudgeSlider(driver, label, delta) {
  const value = await driver.evaluate(`(() => {
    const panel = document.querySelector('[data-blur-panel]')
    if (panel === null) return null
    const slider = [...panel.querySelectorAll('[role="slider"]')].find((node) => {
      return node.getAttribute('aria-label') === ${JSON.stringify(label)}
    })
    if (slider === null || slider === undefined) return null
    const key = ${JSON.stringify(delta > 0 ? 'ArrowRight' : 'ArrowLeft')}
    slider.focus()
    for (let step = 0; step < ${Math.abs(delta)}; step += 1) {
      slider.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    }
    return slider.getAttribute('aria-valuenow')
  })()`)

  if (value === null) {
    throw new Error(`No ${label} slider to move`)
  }

  return value
}

async function sliderValue(driver, label) {
  const value = await driver.evaluate(`(() => {
    const panel = document.querySelector('[data-blur-panel]')
    if (panel === null) return null
    const slider = [...panel.querySelectorAll('[role="slider"]')].find((node) => {
      return node.getAttribute('aria-label') === ${JSON.stringify(label)}
    })
    return slider === undefined ? null : slider.getAttribute('aria-valuenow')
  })()`)

  if (value === null) {
    throw new Error(`No ${label} slider to read`)
  }

  return value
}

async function waitForSlider(driver, label, before) {
  return await driver.waitFor(
    `(() => {
      const panel = document.querySelector('[data-blur-panel]')
      if (panel === null) return false
      const slider = [...panel.querySelectorAll('[role="slider"]')].find((node) => {
        return node.getAttribute('aria-label') === ${JSON.stringify(label)}
      })
      if (slider === undefined) return false
      const value = slider.getAttribute('aria-valuenow')
      return value !== null && value !== ${JSON.stringify(before)} ? value : false
    })()`,
    WAIT_MS,
    `the ${label} slider to move`,
  )
}

async function blurFocusCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e blur focus ${String(Date.now())}`)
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
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await openBlur(driver)

    const blurBefore = await sliderValue(driver, 'Blur')
    const focusBefore = await sliderValue(driver, 'Focus')

    await nudgeSlider(driver, 'Blur', 10)
    await nudgeSlider(driver, 'Focus', 20)

    const blurAfter = await waitForSlider(driver, 'Blur', blurBefore)
    const focusAfter = await waitForSlider(driver, 'Focus', focusBefore)

    if (blurAfter === blurBefore || focusAfter === focusBefore) {
      throw new Error(
        `The sliders did not move: Blur ${String(blurAfter)} Focus ${String(focusAfter)}`,
      )
    }

    const isClicked = await driver.evaluate(`(() => {
      const button = document.querySelector('[data-blur-panel] [data-blur-auto]')
      if (button === null) return false
      button.click()
      return true
    })()`)

    if (!isClicked) {
      throw new Error('The Auto button is missing')
    }

    const focusLabel = await driver.waitFor(
      `(() => {
        const value = document.querySelector('[data-blur-focus-value]')
        return value === null ? false : value.textContent
      })()`,
      WAIT_MS,
      'the Auto focus label',
    )

    if (focusLabel !== 'Auto') {
      throw new Error(`The Focus row did not reset to Auto: ${String(focusLabel)}`)
    }

    const focusReset = await sliderValue(driver, 'Focus')

    if (focusReset !== '50') {
      throw new Error(`The Focus slider did not reset to Auto: ${String(focusReset)}`)
    }
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/tools/**']

export const blurBackgroundCases = [
  {
    name: 'tools/blur-background',
    run: blurCase,
  },
  {
    name: 'tools/blur-focus',
    run: blurFocusCase,
  },
]
