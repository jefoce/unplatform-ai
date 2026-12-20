import sharp from 'sharp'

import { captureDpr2, gotoTab, openApp, proofPhase, resetLocal, setView } from '../lib/dom.mjs'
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

const PIXEL_PROOF_PHASE = proofPhase()
const ICON_MASK_LUMA = 180
const FRACTIONAL_CARD_OFFSET = 0.6
const TINT_DELTA_MIN = 3

function readyStateSource(buttonSelector, state) {
  return `(() => {
    const buttons = [...document.querySelectorAll(${JSON.stringify(buttonSelector)})]
    const button = buttons.find((candidate) => candidate.getClientRects().length > 0)
    if (button === undefined) return false
    let opacity = 1
    for (let node = button; node !== null; node = node.parentElement) {
      opacity *= Number.parseFloat(getComputedStyle(node).opacity)
    }
    const ancestorsSettled = (() => {
      for (let node = button; node !== null; node = node.parentElement) {
        if (!node.getAnimations().every((animation) => animation.playState !== 'running')) return false
      }
      return true
    })()
    const isHovered = button.matches(':hover')
    const isFocused = document.activeElement === button
    const isStateReady =
      ${JSON.stringify(state)} === 'rest'
        ? !isHovered && !isFocused
        : ${JSON.stringify(state)} === 'hover'
          ? isHovered
          : isFocused
    return isStateReady && opacity >= 0.999 && ancestorsSettled
  })()`
}

async function waitFrames(driver) {
  await driver.evaluate(
    `new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve(true)
        })
      })
    })`,
  )
}

async function waitTileSettled(driver, tileSelector) {
  await driver.waitFor(
    `(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector)})
      if (tile === null) return false
      return tile.getAnimations({ subtree: true }).every((animation) => animation.playState !== 'running')
    })()`,
    WAIT_MS,
    'tile animations settled',
  )
}

async function waitActionsHidden(driver, buttonSelector) {
  await driver.waitFor(
    `(() => {
      const buttons = [...document.querySelectorAll(${JSON.stringify(buttonSelector)})]
      const button = buttons.find((candidate) => candidate.getClientRects().length > 0)
      if (button === undefined) return false
      return Number.parseFloat(getComputedStyle(button).opacity) <= 0.001
    })()`,
    WAIT_MS,
    'the card actions hidden',
  )
}

async function readShot(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, info }
}

function lumaAt(pixels, index) {
  const offset = index * 3
  return (
    0.2126 * pixels.data[offset] +
    0.7152 * pixels.data[offset + 1] +
    0.0722 * pixels.data[offset + 2]
  )
}

function maskFromPixels(pixels, threshold) {
  const total = pixels.info.width * pixels.info.height
  const mask = new Uint8Array(total)
  let count = 0
  let sumX = 0
  let sumY = 0

  for (let index = 0; index < total; index += 1) {
    if (lumaAt(pixels, index) > threshold) {
      mask[index] = 1
      count += 1
      sumX += index % pixels.info.width
      sumY += Math.floor(index / pixels.info.width)
    }
  }

  return {
    mask,
    count,
    width: pixels.info.width,
    height: pixels.info.height,
    centroid: count === 0 ? null : { x: sumX / count, y: sumY / count },
  }
}

function maskDiff(left, right) {
  let diff = 0

  for (let index = 0; index < left.mask.length; index += 1) {
    if (left.mask[index] !== right.mask[index]) {
      diff += 1
    }
  }

  return diff
}

function maskSummary(mask) {
  return {
    count: mask.count,
    width: mask.width,
    height: mask.height,
    centroid:
      mask.centroid === null
        ? null
        : {
            x: Math.round(mask.centroid.x * 1000) / 1000,
            y: Math.round(mask.centroid.y * 1000) / 1000,
          },
  }
}

function buttonBackgroundLuma(params) {
  const { pixels, buttonRect, clipOrigin, dpr } = params
  const cssX = buttonRect.left + 4 - clipOrigin.x
  const cssY = buttonRect.top + buttonRect.height / 2 - clipOrigin.y
  const column = Math.min(pixels.info.width - 1, Math.max(0, Math.round(cssX * dpr)))
  const row = Math.min(pixels.info.height - 1, Math.max(0, Math.round(cssY * dpr)))

  return lumaAt(pixels, row * pixels.info.width + column)
}

async function readButtonRect(driver, buttonSelector) {
  return driver.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(buttonSelector)})
    const rect = button.getBoundingClientRect()
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  })()`)
}

async function captureButtonMask(driver, params) {
  const { buttonSelector, name, clip, dpr } = params
  const buttonRect = await readButtonRect(driver, buttonSelector)
  const file = await driver.captureScreenshot(name, clip)
  const pixels = await readShot(file)
  const mask = maskFromPixels(pixels, ICON_MASK_LUMA)
  const backgroundLuma = buttonBackgroundLuma({
    pixels,
    buttonRect,
    clipOrigin: { x: Math.round(clip.x), y: Math.round(clip.y) },
    dpr,
  })
  return { file, buttonRect, mask, backgroundLuma, pixels }
}

async function pauseRevealAtEnd(driver, params) {
  const { buttonSelector, tileSelector } = params
  const paused = await driver.evaluate(`new Promise((resolve) => {
    const button = document.querySelector(${JSON.stringify(buttonSelector)})
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    const started = performance.now()
    const check = () => {
      const animations = tile.getAnimations({ subtree: true })
      const reveal = animations.find((animation) => {
        return (
          animation.effect !== null &&
          animation.effect.target === button &&
          animation.playState === 'running'
        )
      })
      if (reveal !== undefined) {
        reveal.pause()
        const timing = reveal.effect.getComputedTiming()
        reveal.currentTime = Math.max(0, Number(timing.duration) - 0.5)
        for (const animation of animations) {
          if (animation !== reveal) {
            animation.finish()
          }
        }
        resolve(true)
        return
      }
      if (performance.now() - started > 2000) {
        resolve(false)
        return
      }
      requestAnimationFrame(check)
    }
    check()
  })`)

  if (!paused) {
    throw new Error(`The reveal transition never started for ${buttonSelector}`)
  }
}

async function measureCardPixels(context, params) {
  const { driver, width, height } = context
  const { target, failures } = params
  const { name: targetName, tileId, buttonLabel } = target
  const tileSelector = `#history-item-${tileId}`
  const buttonSelector = `${tileSelector} button[aria-label="${buttonLabel}"]`

  await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    tile.scrollIntoView({ block: 'center' })
    return true
  })()`)
  await waitFrames(driver)
  await waitTileSettled(driver, tileSelector)

  const placement = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    const left = Number.parseFloat(getComputedStyle(tile).left)
    tile.style.left = String(left + ${String(FRACTIONAL_CARD_OFFSET)}) + 'px'
    for (const node of tile.querySelectorAll('img, video')) {
      node.style.visibility = 'hidden'
    }
    window.dispatchEvent(new Event('resize'))
    return { left, next: tile.style.left }
  })()`)
  await waitFrames(driver)
  const rect = await driver.evaluate(`(() => {
    const tile = document.querySelector(${JSON.stringify(tileSelector)})
    const box = tile.getBoundingClientRect()
    return { left: box.left, top: box.top, width: box.width, height: box.height }
  })()`)
  console.log(
    `# hover-icon-pixels ${targetName} width ${String(width)} placement ${JSON.stringify({ placement, rect })}`,
  )

  if (Math.abs(rect.left - Math.round(rect.left)) < 0.05) {
    throw new Error(`The ${targetName} card is not on a fractional x: ${String(rect.left)}`)
  }

  for (const dpr of [2, 1]) {
    await driver.setViewport(width, height, dpr)
    await driver.waitFor(
      `window.devicePixelRatio === ${String(dpr)}`,
      WAIT_MS,
      `dpr ${String(dpr)}`,
    )
    await waitFrames(driver)
    await movePointer(driver, 1, 1)
    await waitActionsHidden(driver, buttonSelector)
    await waitTileSettled(driver, tileSelector)
    await pointInside(driver, tileSelector, 0.25, 0.75)
    await driver.waitFor(
      readyStateSource(buttonSelector, 'rest'),
      WAIT_MS,
      `${buttonSelector} rest`,
    )
    await waitTileSettled(driver, tileSelector)

    const restRect = await readButtonRect(driver, buttonSelector)
    const clip = {
      x: restRect.left - 2,
      y: restRect.top - 2,
      width: restRect.width + 4,
      height: restRect.height + 4,
    }
    const prefix = `hover-icon-pixels-${targetName}-${String(width)}-dpr${String(dpr)}`
    const rest = await captureButtonMask(driver, {
      buttonSelector,
      name: `${prefix}-rest`,
      clip,
      dpr,
    })

    await movePointer(driver, 1, 1)
    await waitActionsHidden(driver, buttonSelector)
    await waitTileSettled(driver, tileSelector)
    await pointInside(driver, tileSelector, 0.25, 0.75)
    await driver.hover(buttonSelector)
    await pauseRevealAtEnd(driver, { buttonSelector, tileSelector })
    await driver.waitFor(
      readyStateSource(buttonSelector, 'hover'),
      WAIT_MS,
      `${buttonSelector} hover`,
    )
    await waitFrames(driver)
    const hover = await captureButtonMask(driver, {
      buttonSelector,
      name: `${prefix}-hover`,
      clip,
      dpr,
    })

    const drift = maskDiff(rest.mask, hover.mask)
    const tintDelta = Math.abs(rest.backgroundLuma - hover.backgroundLuma)
    console.log(
      `# hover-icon-pixels ${targetName} width ${String(width)} dpr ${String(dpr)} rest ${JSON.stringify(maskSummary(rest.mask))} hover ${JSON.stringify(maskSummary(hover.mask))} drift ${String(drift)} tint ${tintDelta.toFixed(2)}`,
    )

    if (rest.mask.count === 0 || hover.mask.count === 0) {
      failures.push(`${targetName} dpr ${String(dpr)}: icon mask is empty`)
    }

    if (drift !== 0) {
      failures.push(
        `${targetName} dpr ${String(dpr)}: icon alpha mask moved ${String(drift)} px (rest ${JSON.stringify(maskSummary(rest.mask))}, hover ${JSON.stringify(maskSummary(hover.mask))})`,
      )
    }

    if (tintDelta < TINT_DELTA_MIN) {
      failures.push(
        `${targetName} dpr ${String(dpr)}: hover tint changed by ${tintDelta.toFixed(2)} luma, expected at least ${String(TINT_DELTA_MIN)}`,
      )
    }

    if (dpr === 2) {
      await captureDpr2({
        driver,
        width,
        height,
        name: `hover-icon-card-actions-${targetName}-${String(width)}-${PIXEL_PROOF_PHASE}`,
      })
      console.log(`# hover-icon-pixels button proof ${hover.file}`)
    }

    await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileSelector)})
      for (const animation of tile.getAnimations({ subtree: true })) {
        animation.cancel()
      }
      return true
    })()`)
    await movePointer(driver, 1, 1)
    await waitFrames(driver)
  }

  await driver.setViewport(width, height, 1)
}

async function hoverIconPixels(context) {
  const { driver } = context
  const image = await context.fixture('savedImage')
  const failures = []

  await openApp(context)
  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await gotoTab(driver, 'Image')
  await resetLocal(driver, [VIEW_KEY])
  await setView(driver, 'Masonry')
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(`#history-item-${image.outputs[0].id} [data-landmark="history-tile"]`)})`,
    WAIT_MS,
    'the saved image tile',
  )

  await measureCardPixels(context, {
    target: {
      name: 'image',
      tileId: image.outputs[0].id,
      buttonLabel: 'Download',
    },
    failures,
  })

  await resetLocal(driver, [VIEW_KEY]).catch(() => null)

  if (failures.length > 0) {
    throw new Error(`Hover icon pixels failed:\n${failures.join('\n')}`)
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
  {
    name: 'hover-icon-anchoring/pixels',
    run: hoverIconPixels,
  },
]
