import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000

function tileOf(id) {
  return `#history-item-${id}`
}

async function openTool(driver, label) {
  // The pill toggles its popover, so an open panel must close before the menu opens again.
  if (await driver.evaluate(`window.__e2e.exists('[data-tool-open="true"]')`)) {
    await driver.pressKey('Escape')
    await driver.waitFor(
      `window.__e2e.exists('[data-tool-open="false"]')`,
      WAIT_MS,
      'the open tool panel to close',
    )
  }

  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${label} menu item is not usable`)
  }
}

async function openBlur(driver) {
  await openTool(driver, 'Blur background')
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
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-blur-preview]')`,
      WAIT_MS,
      'the Blur preview on a plain record',
    )

    const panel = await driver.evaluate(`(() => {
      const root = document.querySelector('[data-blur-panel]')
      if (root === null) return null
      const slider = root.querySelector('[role="slider"]')
      const button = root.querySelectorAll('[data-tool-primary]')
      return {
        value: slider === null ? null : slider.getAttribute('aria-valuenow'),
        primaryCount: button.length,
      }
    })()`)

    if (panel === null || panel.value !== '50' || panel.primaryCount !== 1) {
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

/**
 * Drags the Focus thumb with real pointer events, so the press is observed
 * before the release starts the hold.
 */
async function pressFocusSlider(driver) {
  const rects = await driver.evaluate(`(() => {
    const thumb = [...document.querySelectorAll('[data-blur-panel] [role="slider"]')].find((node) => {
      return node.getAttribute('aria-label') === 'Focus'
    })
    const track = thumb === undefined ? null : thumb.parentElement
    if (thumb === undefined || thumb === null || track === null) return null
    const t = thumb.getBoundingClientRect()
    const r = track.getBoundingClientRect()
    return {
      from: { x: t.left + t.width / 2, y: t.top + t.height / 2 },
      to: { x: r.left + r.width * 0.7, y: t.top + t.height / 2 },
    }
  })()`)

  if (rects === null) {
    throw new Error('No Focus slider to drag')
  }

  const { from, to } = rects

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: to.x,
    y: to.y,
    button: 'left',
    buttons: 1,
  })

  return to
}

async function releaseSlider(driver, point) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

/**
 * Moves the pointer off the Focus row, so a hover that started the dots ends
 * and the release hold runs.
 */
async function leaveFocusSlider(driver) {
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: 40,
    y: 40,
  })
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
    await driver.waitFor(`window.__e2e.exists('[data-blur-preview]')`, WAIT_MS, 'the Blur preview')

    const hasFullChecker = await driver.evaluate(`(() => {
      const layer = document.querySelector('[data-blur-preview-layer]')
      if (layer === null) return true
      return layer.querySelector('[data-alpha-checker]') !== null
    })()`)

    if (hasFullChecker) {
      throw new Error('The alpha checker is a full-size layer over the photo')
    }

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

    const hasAutoButton = await driver.evaluate(
      `window.__e2e.exists('[data-blur-panel] [data-blur-auto]')`,
    )

    if (hasAutoButton) {
      throw new Error('The Auto button is still rendered while Auto is active')
    }

    const focusReset = await sliderValue(driver, 'Focus')

    if (focusReset !== '50') {
      throw new Error(`The Focus slider did not reset to Auto: ${String(focusReset)}`)
    }

    const focusPoint = await pressFocusSlider(driver)

    // The viewer stage, not the bar, must paint the dots for the panel drag.
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"] [data-blur-dots]')`,
      2_000,
      'the focus dots in the dialog while dragging',
    )

    const dotsShot = await driver.captureScreenshot('blur-dots-active')
    console.log(`# screenshot ${dotsShot}`)

    await releaseSlider(driver, focusPoint)
    await leaveFocusSlider(driver)
    // The 100 ms fade plus the 150 ms crossfade must leave no dots in the dialog.
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [data-blur-dots]')`,
      2_000,
      'the focus dots to clear after the hold and fade',
    )
    await driver.waitFor(
      `document.querySelector('[data-blur-photo]')?.getAttribute('data-blur-photo-dimmed') === 'false'`,
      2_000,
      'the photo to come back',
    )

    const photoShot = await driver.captureScreenshot('blur-dots-cleared')
    console.log(`# screenshot ${photoShot}`)

    // Clicking the open pill would only close the panel, so openTool closes it first.
    await openTool(driver, 'Upscale')
    await driver.waitFor(
      `!window.__e2e.exists('[data-blur-panel]')`,
      WAIT_MS,
      'the Blur panel to close',
    )

    await openBlur(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-blur-preview]')`,
      WAIT_MS,
      'the Blur preview after another tool',
    )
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
