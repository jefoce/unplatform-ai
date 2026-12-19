import { gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 15_000
const VIEW_KEY = STORAGE_KEYS.imageView
const POSITION_TOLERANCE = 0.01

async function movePointer(driver, x, y) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
}

async function pointInside(driver, selector, fractionX, fractionY) {
  const point = await driver.evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})]
    const node = nodes.find((candidate) => candidate.getClientRects().length > 0)
    if (node === undefined) return null
    const rect = node.getBoundingClientRect()
    return {
      x: rect.left + rect.width * ${String(fractionX)},
      y: rect.top + rect.height * ${String(fractionY)},
    }
  })()`)

  if (point === null) {
    throw new Error(`No visible element for pointer point: ${selector}`)
  }

  await movePointer(driver, point.x, point.y)
}

function measureSource(params) {
  const { buttonSelector, iconMode, state } = params

  return `(() => {
    const buttons = [...document.querySelectorAll(${JSON.stringify(buttonSelector)})]
    const button = buttons.find((candidate) => candidate.getClientRects().length > 0)
    if (button === undefined) return null
    let icon = button.querySelector('svg')
    if (${JSON.stringify(iconMode)} === 'model') {
      const tile = button.querySelector('[data-model-icon]')
      icon = tile === null ? null : tile.firstElementChild
    }
    if (icon === null || icon === undefined) return null
    const ancestors = []
    for (let node = button; node !== null; node = node.parentElement) {
      ancestors.push(node)
    }
    let opacity = 1
    for (const node of ancestors) {
      opacity *= Number.parseFloat(getComputedStyle(node).opacity)
    }
    const animationsSettled = ancestors.every((node) => {
      return node.getAnimations().every((animation) => animation.playState !== 'running')
    })
    const isHovered = button.matches(':hover')
    const isFocused = document.activeElement === button
    const isFocusVisible = button.matches(':focus-visible')
    const isStateReady =
      ${JSON.stringify(state)} === 'rest'
        ? !isHovered && !isFocused
        : ${JSON.stringify(state)} === 'hover'
          ? isHovered
          : isFocused && isFocusVisible
    if (!isStateReady || opacity < 0.999 || !animationsSettled) return null
    const buttonRect = button.getBoundingClientRect()
    const iconRect = icon.getBoundingClientRect()
    return {
      dpr: window.devicePixelRatio,
      button: {
        left: buttonRect.left,
        top: buttonRect.top,
        width: buttonRect.width,
        height: buttonRect.height,
      },
      icon: {
        left: iconRect.left,
        top: iconRect.top,
        width: iconRect.width,
        height: iconRect.height,
      },
    }
  })()`
}

async function measureState(driver, target, state) {
  const source = measureSource({
    buttonSelector: target.buttonSelector,
    iconMode: target.iconMode ?? 'svg',
    state,
  })

  return driver.waitFor(source, WAIT_MS, `${target.name} at ${state}`)
}

async function focusFromKeyboard(driver, params) {
  const { buttonSelector, name } = params

  if (!params.keepFocus) {
    await driver.evaluate(`document.activeElement?.blur()`)
  }

  await driver.pressKey('Tab')
  const focused = await driver.evaluate(`(() => {
    const buttons = [...document.querySelectorAll(${JSON.stringify(buttonSelector)})]
    const button = buttons.find((candidate) => candidate.getClientRects().length > 0)
    if (button === undefined) return false
    button.focus()
    return true
  })()`)

  if (!focused) {
    throw new Error(`No focusable target for ${name}`)
  }
}

async function measureTarget(driver, target) {
  await movePointer(driver, 1, 1)
  await driver.evaluate(`document.activeElement?.blur()`)
  await target.restPoint()
  const rest = await measureState(driver, target, 'rest')
  await driver.hover(target.buttonSelector)
  const hover = await measureState(driver, target, 'hover')
  await movePointer(driver, 1, 1)
  await focusFromKeyboard(driver, {
    buttonSelector: target.buttonSelector,
    name: target.name,
    keepFocus: target.keepFocus === true,
  })
  const focus = await measureState(driver, target, 'focus')
  await driver.evaluate(`document.activeElement?.blur()`)
  await movePointer(driver, 1, 1)

  return { rest, hover, focus }
}

function offsetOf(measurement) {
  return {
    x: measurement.icon.left - measurement.button.left,
    y: measurement.icon.top - measurement.button.top,
  }
}

function rounded(value) {
  return Math.round(value * 100) / 100
}

function sameValue(left, right) {
  return Math.abs(left - right) <= POSITION_TOLERANCE
}

function closeToDevicePixel(value, dpr) {
  const scaled = value * dpr
  return Math.abs(scaled - Math.round(scaled)) <= POSITION_TOLERANCE
}

function recordTarget(failures, target, measured) {
  const states = ['rest', 'hover', 'focus']
  const rest = measured.rest

  console.log(
    `# hover-icon ${target.name} button ${String(rounded(rest.button.width))}x${String(rounded(rest.button.height))} icon ${String(rounded(rest.icon.width))}x${String(rounded(rest.icon.height))} offset ${String(rounded(offsetOf(rest).x))},${String(rounded(offsetOf(rest).y))}`,
  )

  for (const state of states) {
    const current = measured[state]
    const boxDelta = {
      left: rounded(current.icon.left - rest.icon.left),
      top: rounded(current.icon.top - rest.icon.top),
      width: rounded(current.icon.width - rest.icon.width),
      height: rounded(current.icon.height - rest.icon.height),
    }
    const offset = offsetOf(current)

    console.log(
      `# hover-icon ${target.name} ${state} dx ${String(boxDelta.left)} dy ${String(boxDelta.top)} dw ${String(boxDelta.width)} dh ${String(boxDelta.height)} offset ${String(rounded(offset.x))},${String(rounded(offset.y))}`,
    )

    const stateMatches =
      sameValue(current.icon.left, rest.icon.left) &&
      sameValue(current.icon.top, rest.icon.top) &&
      sameValue(current.icon.width, rest.icon.width) &&
      sameValue(current.icon.height, rest.icon.height)

    if (!stateMatches) {
      failures.push(
        `${target.name} ${state} icon box moved: ${JSON.stringify({ rest: rest.icon, current: current.icon })}`,
      )
    }

    const buttonMatches =
      sameValue(current.button.left, rest.button.left) &&
      sameValue(current.button.top, rest.button.top) &&
      sameValue(current.button.width, rest.button.width) &&
      sameValue(current.button.height, rest.button.height)

    if (!buttonMatches) {
      failures.push(
        `${target.name} ${state} button box moved: ${JSON.stringify({ rest: rest.button, current: current.button })}`,
      )
    }

    if (!closeToDevicePixel(offset.x, current.dpr) || !closeToDevicePixel(offset.y, current.dpr)) {
      failures.push(
        `${target.name} ${state} icon is not centered on a device pixel: offset ${String(rounded(offset.x))},${String(rounded(offset.y))} at dpr ${String(current.dpr)}`,
      )
    }

    for (const dimension of ['width', 'height']) {
      const size = current.icon[dimension]

      if (!sameValue(size, Math.round(size)) || Math.round(size) % 2 !== 0) {
        failures.push(
          `${target.name} ${state} icon ${dimension} ${String(rounded(size))} is not an even pixel size`,
        )
      }
    }
  }
}

async function closeMenu(driver) {
  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[data-model-menu]')`,
    WAIT_MS,
    'the model menu to close',
  )
}

async function anchorCardActions(driver, failures, imageTileId) {
  const tileSelector = `#history-item-${imageTileId}`
  const restPoint = async () => {
    await pointInside(driver, tileSelector, 0.25, 0.75)
  }

  for (const label of ['Like', 'Download', 'Reference', 'More actions']) {
    const target = {
      name: `card-${label}`,
      buttonSelector: `${tileSelector} button[aria-label="${label}"]`,
      restPoint,
    }
    const measured = await measureTarget(driver, target)
    recordTarget(failures, target, measured)
  }
}

async function anchorTopbar(driver, failures) {
  const target = {
    name: 'topbar-settings',
    buttonSelector: '[data-header-actions] button[aria-label^="Settings"]',
    restPoint: async () => {
      await movePointer(driver, 1, 1)
    },
  }
  const measured = await measureTarget(driver, target)
  recordTarget(failures, target, measured)
}

async function anchorModelRow(driver, failures) {
  const target = {
    name: 'model-row',
    buttonSelector: '[data-model-menu] [data-demo-model]:has([data-model-icon] > *)',
    iconMode: 'model',
    restPoint: async () => {
      await movePointer(driver, 1, 1)
    },
    keepFocus: true,
  }
  const measured = await measureTarget(driver, target)
  recordTarget(failures, target, measured)
}

async function anchorViewer(driver, failures) {
  const closeTarget = {
    name: 'viewer-close',
    buttonSelector: '[role="dialog"] button[aria-label="Close"]',
    restPoint: async () => {
      await movePointer(driver, 1, 1)
    },
  }
  const referenceTarget = {
    name: 'viewer-reference',
    buttonSelector: '[data-slot="toolbar"] button:has(svg):not([aria-label="Tools"])',
    restPoint: async () => {
      await pointInside(driver, '[data-media-stage]', 0.5, 0.5)
    },
  }
  const moreTarget = {
    name: 'viewer-details-more',
    buttonSelector: '[role="dialog"] button[aria-label="More actions"]',
    restPoint: async () => {
      await pointInside(driver, '[data-details-panel]', 0.5, 0.25)
    },
  }

  for (const target of [closeTarget, referenceTarget, moreTarget]) {
    const measured = await measureTarget(driver, target)
    recordTarget(failures, target, measured)
  }
}

async function hoverIconAnchoring(context) {
  const { driver } = context
  const image = await context.fixture('savedImage')
  const imageTileId = image.outputs[0].id
  const failures = []

  await openApp(context)
  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await gotoTab(driver, 'Image')
  await resetLocal(driver, [VIEW_KEY])
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`#history-item-${imageTileId} [data-landmark="history-tile"]`)})`,
    WAIT_MS,
    'the saved image tile',
  )

  await anchorCardActions(driver, failures, imageTileId)
  await anchorTopbar(driver, failures)

  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-model-menu] [data-demo-model] [data-model-icon] > *')`,
    WAIT_MS,
    'the model rows',
  )
  await anchorModelRow(driver, failures)
  await closeMenu(driver)

  await driver.click(`#history-item-${imageTileId} [data-landmark="history-tile"]`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await anchorViewer(driver, failures)
  await driver.click('[role="dialog"] button[aria-label="Close"]')
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer to close')

  await resetLocal(driver, [VIEW_KEY]).catch(() => null)

  if (failures.length > 0) {
    throw new Error(`Hover icon anchoring failed:\n${failures.join('\n')}`)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/history/**',
  'src/features/generator/model/**',
  'src/features/workspace/**',
  'src/features/viewers/**',
  'src/ui/**',
]

export const hoverIconAnchoringCases = [
  {
    name: 'hover-icon-anchoring/buttons',
    run: hoverIconAnchoring,
  },
]
