import { captureDpr2, gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const ISLAND = '[data-island]'
const VISIBLE_ITEMS = 'main[data-landmark="studio-main"]:not([hidden]) [id^="history-item-"]'
const VISIBLE_SCROLL = `[...document.querySelectorAll('main[data-landmark="studio-main"]:not([hidden]) div')].find((node) => {
  return node.getClientRects().length > 0 && getComputedStyle(node).overflowY === 'auto' && node.querySelector('[id^="history-item-"]') !== null
})`

const TRIGGERS = [
  {
    key: 'slider',
    selector: `${ISLAND} [role="slider"][aria-label="Zoom"]`,
    open: null,
  },
  {
    key: 'filter',
    selector: `${ISLAND} [data-landmark="filter-trigger"]`,
    open: `window.__e2e.all('[role="dialog"]').some((node) => node.querySelector('[aria-label="Search prompts"]') !== null)`,
  },
  {
    key: 'jobs',
    selector: `${ISLAND} [data-jobs-trigger]`,
    open: `window.__e2e.exists('[data-jobs-popover]')`,
  },
  {
    key: 'credits',
    selector: `${ISLAND} [data-header-actions] button[aria-label*="credit" i]`,
    open: `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('Top up'))`,
  },
]

async function movePointerAway(driver) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 })
}

async function mouseClickAt(driver, x, y) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  })
}

async function pressEnter(driver) {
  const enter = {
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    nativeVirtualKeyCode: 13,
  }

  await driver.send('Input.dispatchKeyEvent', { ...enter, type: 'keyDown', text: '\r' })
  await driver.send('Input.dispatchKeyEvent', { ...enter, type: 'keyUp' })
}

async function waitForIsland(driver, mode, message) {
  const opacityCheck =
    mode === 'faded'
      ? `Math.abs(Number(getComputedStyle(island).opacity) - 0.1) < 0.02`
      : `Number(getComputedStyle(island).opacity) > 0.9`

  await driver.waitFor(
    `(() => {
      const island = document.querySelector(${JSON.stringify(ISLAND)})
      if (island === null) return false
      const isSettled = island
        .getAnimations()
        .every((animation) => animation.playState !== 'running')
      return ${opacityCheck} && isSettled
    })()`,
    10_000,
    message,
  )
}

async function waitForPopoverClosed(driver, key) {
  await driver.waitFor(
    `!window.__e2e.exists('[role="dialog"]') && !window.__e2e.exists('[data-jobs-popover]')`,
    10_000,
    `the ${key} popover to close`,
  )
}

async function prepareFadedIsland(context) {
  const { driver, server } = context
  const suffix = String(Date.now())

  for (const part of ['a', 'b']) {
    await seedImage(server, `e2e island fade ${part} ${suffix}`, {
      count: 4,
      aspectRatio: '9:16',
      presetId: 'seedream-5-0-lite',
      resolution: '2K',
    })
  }

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageView])
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.all(${JSON.stringify(VISIBLE_ITEMS)}).length >= 8`,
    WAIT_MS,
    'the image tiles',
  )
  await driver.waitFor(
    `(() => {
      const trigger = document.querySelector(${JSON.stringify(TRIGGERS[3].selector)})
      return trigger !== null && trigger.getAttribute('aria-busy') === 'false'
    })()`,
    WAIT_MS,
    'the credits trigger to settle',
  )
  await movePointerAway(driver)

  const moved = await driver.evaluate(`(() => {
    const scroll = ${VISIBLE_SCROLL}
    if (scroll === undefined) return false
    scroll.scrollTop = 200
    return true
  })()`)

  if (!moved) {
    throw new Error('No image feed scroll container')
  }

  await waitForIsland(driver, 'faded', 'the faded workspace island after scroll')
}

async function fadePopupCase(context, trigger) {
  const { driver, width, height } = context
  const { key, selector, open } = trigger

  await prepareFadedIsland(context)
  await driver.mouseClick(selector)
  await waitForIsland(driver, 'visible', `the workspace island to show while ${key} is active`)
  await movePointerAway(driver)

  if (key === 'slider') {
    await waitForIsland(
      driver,
      'faded',
      `the workspace island to fade after clicking the ${key} thumb`,
    )
  } else {
    await driver.waitFor(open, WAIT_MS, `the ${key} popover`)
    await waitForIsland(
      driver,
      'visible',
      `the workspace island to stay visible while the ${key} popover is open`,
    )

    await driver.pressKey('Escape')
    await waitForPopoverClosed(driver, key)
    await waitForIsland(
      driver,
      'faded',
      `the workspace island to fade after closing the ${key} popover with Escape`,
    )

    await driver.mouseClick(selector)
    await driver.waitFor(open, WAIT_MS, `the reopened ${key} popover`)
    await movePointerAway(driver)
    await waitForIsland(
      driver,
      'visible',
      `the workspace island to stay visible while the ${key} popover is reopened`,
    )
    await mouseClickAt(driver, 2, 2)
    await waitForPopoverClosed(driver, key)
    await waitForIsland(
      driver,
      'faded',
      `the workspace island to fade after closing the ${key} popover with an outside click`,
    )

    await driver.mouseClick(selector)
    await driver.waitFor(open, WAIT_MS, `the ${key} popover for a toggle close`)
    await movePointerAway(driver)
    await waitForIsland(
      driver,
      'visible',
      `the workspace island to stay visible while the ${key} popover is toggled open`,
    )
    await driver.mouseClick(selector)
    await waitForPopoverClosed(driver, key)
    await movePointerAway(driver)
    await waitForIsland(
      driver,
      'faded',
      `the workspace island to fade after closing the ${key} popover with its trigger`,
    )
  }

  console.log(`# ${key} trigger fades the island at ${String(width)}`)
  await captureDpr2({
    driver,
    width,
    height,
    name: `workspace-island-fade-${key}-${String(width)}`,
  })
}

function triggerCase(trigger) {
  return (context) => {
    return fadePopupCase(context, trigger)
  }
}

async function tabFocusKeepsVisible(context) {
  const { driver, width, height } = context

  await prepareFadedIsland(context)

  const triggers = TRIGGERS.map((trigger) => {
    return { key: trigger.key, selector: trigger.selector }
  })
  const reached = new Set()

  for (let index = 0; index < 60 && reached.size < triggers.length; index += 1) {
    await driver.pressKey('Tab')

    const matched = await driver.evaluate(`(() => {
      const active = document.activeElement
      if (!(active instanceof Element)) return null
      const triggers = ${JSON.stringify(triggers)}
      const hit = triggers.find((trigger) => active.matches(trigger.selector))
      if (hit === undefined) return null
      return { key: hit.key, focusVisible: active.matches(':focus-visible') }
    })()`)

    if (matched === null) {
      continue
    }

    if (!matched.focusVisible) {
      throw new Error(`The ${matched.key} trigger did not match :focus-visible after Tab`)
    }

    reached.add(matched.key)
    await waitForIsland(
      driver,
      'visible',
      `the workspace island to show while keyboard focus is on ${matched.key}`,
    )

    if (matched.key === 'filter') {
      await pressEnter(driver)
      await driver.waitFor(TRIGGERS[1].open, WAIT_MS, 'the filter popover from the keyboard')
      await driver.pressKey('Escape')
      await waitForPopoverClosed(driver, 'filter')
      await driver.waitFor(
        `document.activeElement === document.querySelector(${JSON.stringify(TRIGGERS[1].selector)})`,
        10_000,
        'the filter trigger to keep keyboard focus after Escape',
      )
      await waitForIsland(
        driver,
        'visible',
        'the workspace island to stay visible after closing the filter popover from the keyboard',
      )
    }
  }

  if (reached.size !== triggers.length) {
    throw new Error(
      `Tab focus reached ${JSON.stringify([...reached])} of ${JSON.stringify(triggers.map((trigger) => trigger.key))}`,
    )
  }

  console.log(`# tab focus keeps the island visible at ${String(width)}`)
  await captureDpr2({
    driver,
    width,
    height,
    name: `workspace-island-focus-${String(width)}`,
  })
}

export const widths = [1440, 2560]

export const globs = ['src/features/workspace/**']

export const workspaceIslandFadeCases = [
  ...TRIGGERS.map((trigger) => {
    return {
      name: `workspace-island/fade-${trigger.key}`,
      run: triggerCase(trigger),
    }
  }),
  {
    name: 'workspace-island/tab-focus',
    run: tabFocusKeepsVisible,
  },
]
