import { describeBootState } from './boot-state.mjs'

const APP_TITLE = 'Unplatform AI'
const OPTION_WAIT_MS = 30_000

export async function openApp(context) {
  const { driver, server, width, height } = context

  await driver.setViewport(width, height)
  await driver.setSessionCookie(server.token, new URL(server.baseUrl).origin)
  await driver.navigate(server.baseUrl)
  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app shell',
  )
}

export async function gotoTab(driver, label) {
  await driver.clickText(label)
  const panel = label === 'Image' ? '[data-image-prompt-bar]' : '[data-generator-panel]'

  await driver.waitFor(
    `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) ${panel}')`,
    15_000,
    `the ${label} tab`,
  )
}

export async function setView(driver, label) {
  try {
    await driver.waitFor(
      `window.__e2e.all('[data-history-controls] [role="tab"]').some((node) => {
        return node.getClientRects().length > 0 && node.innerText.trim() === ${JSON.stringify(label)}
      })`,
      15_000,
      `the ${label} view control`,
    )
  } catch (error) {
    const timeout = error instanceof Error ? error.message : String(error)

    throw new Error(
      `No visible ${label} view control. The history or workspace toolbar has not mounted on this tab. ${timeout}`,
      { cause: error },
    )
  }

  const clicked = await driver.evaluate(`window.__e2e.clickText(${JSON.stringify(label)})`)

  if (!clicked) {
    throw new Error(`No view button: ${label} | ${await describeBootState(driver)}`)
  }

  await driver.waitFor(
    `window.__e2e.all('[role="tab"][aria-selected="true"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    10_000,
    `the ${label} view`,
  )
}

const PROMPT_SELECTOR = 'main[data-landmark="studio-main"]:not([hidden]) [aria-label="Prompt"]'
const PROMPT_POLL_MS = 3000
const PROMPT_ATTEMPTS = 3
const PROMPT_HOLD_MS = 300

// Meta on macOS, Control elsewhere. The keyboard select-all updates Lexical's
// own selection, which a DOM Range does not.
const SELECT_ALL_MODIFIERS = process.platform === 'darwin' ? 4 : 2
const KEY_A = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 }

/**
 * Focuses the prompt and selects its content, so the next insert replaces it.
 */
async function focusPrompt(driver) {
  const isFocused = await driver.evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(PROMPT_SELECTOR)})]
    const editor = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    if (editor === undefined) return false
    editor.focus()
    if (document.activeElement !== editor) editor.focus()
    return document.activeElement === editor
  })()`)

  if (!isFocused) {
    return false
  }

  await driver.send('Input.dispatchKeyEvent', {
    ...KEY_A,
    type: 'keyDown',
    modifiers: SELECT_ALL_MODIFIERS,
  })
  await driver.send('Input.dispatchKeyEvent', {
    ...KEY_A,
    type: 'keyUp',
    modifiers: SELECT_ALL_MODIFIERS,
  })

  return true
}

/**
 * Waits two frames so a prompt the editor got while focusing has settled.
 * Typing into a half-applied editor drops the input.
 */
async function settlePromptEditor(driver) {
  await driver.evaluate(`new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve(true)
      })
    })
  })`)
}

/**
 * Types into the prompt editor, surviving the rebuild that follows reference
 * uploads. The first attempt is a plain focus and insert. Retries select all
 * first so they replace instead of appending.
 */
export async function setPrompt(driver, text) {
  const hasText = `(window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}) ?? '').includes(${JSON.stringify(text)})`
  let lastTimeout

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(PROMPT_SELECTOR)})`,
    10_000,
    'the prompt editor',
  )

  for (let attempt = 1; attempt <= PROMPT_ATTEMPTS; attempt += 1) {
    if (attempt === 1) {
      await driver.typeInto(PROMPT_SELECTOR, text)
    } else {
      const isFocused = await focusPrompt(driver)

      if (!isFocused) {
        continue
      }

      await driver.type(text)
    }

    try {
      await driver.waitFor(hasText, PROMPT_POLL_MS, 'the prompt text')
    } catch (error) {
      // Deliberate retry: a reference upload rebuilds the editor and drops the text.
      lastTimeout = error instanceof Error ? error.message : String(error)
      continue
    }

    await new Promise((resolve) => setTimeout(resolve, PROMPT_HOLD_MS))

    if (await driver.evaluate(hasText)) {
      return
    }
  }

  const observed = await driver.evaluate(`({
    promptText: window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}),
    innerText: document.querySelector(${JSON.stringify(PROMPT_SELECTOR)})?.innerText ?? '',
  })`)

  throw new Error(
    `The prompt text never stuck. expected=${JSON.stringify(text)} promptText=${JSON.stringify(observed.promptText)} innerText=${JSON.stringify(observed.innerText)} lastTimeout=${JSON.stringify(lastTimeout ?? 'none')}`,
  )
}

/**
 * Clears the prompt text in place, marking the prompt as touched.
 */
export async function clearPrompt(driver) {
  const isFocused = await focusPrompt(driver)

  if (!isFocused) {
    throw new Error('The prompt editor could not be focused to clear it')
  }

  await driver.pressKey('Backspace', 'Backspace')
  await driver.waitFor(
    `(window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}) ?? '') === ''`,
    10_000,
    'the cleared prompt text',
  )
}

/**
 * Replaces the whole prompt. Selects all first, because a multi-line mask
 * prompt would otherwise append twice. The promptText helper flattens the
 * line breaks, so the check compares the flattened text on both sides.
 */
export async function replacePrompt(driver, text) {
  const flat = text.replace(/\s+/g, ' ').trim()
  const hasText = `(window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}) ?? '').includes(${JSON.stringify(flat)})`
  let lastTimeout

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(PROMPT_SELECTOR)})`,
    10_000,
    'the prompt editor',
  )

  for (let attempt = 1; attempt <= PROMPT_ATTEMPTS; attempt += 1) {
    const isFocused = await focusPrompt(driver)

    if (!isFocused) {
      continue
    }

    await settlePromptEditor(driver)
    await driver.type(text)

    try {
      await driver.waitFor(hasText, PROMPT_POLL_MS, 'the prompt text')
    } catch (error) {
      // Deliberate retry: the editor can rebuild under a slow first insert.
      lastTimeout = error instanceof Error ? error.message : String(error)
      continue
    }

    await new Promise((resolve) => setTimeout(resolve, PROMPT_HOLD_MS))

    if (await driver.evaluate(hasText)) {
      return
    }
  }

  const observed = await driver.evaluate(`({
    promptText: window.__e2e.promptText(${JSON.stringify(PROMPT_SELECTOR)}),
    innerText: document.querySelector(${JSON.stringify(PROMPT_SELECTOR)})?.innerText ?? '',
  })`)

  throw new Error(
    `The prompt replacement never stuck. expected=${JSON.stringify(text)} promptText=${JSON.stringify(observed.promptText)} innerText=${JSON.stringify(observed.innerText)} lastTimeout=${JSON.stringify(lastTimeout ?? 'none')}`,
  )
}

/**
 * Fills every area placeholder with text so the mask gate can enable Generate.
 */
export async function fillMaskAreaText(driver, text) {
  const placeholder = '<describe the change>'

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(PROMPT_SELECTOR)})`,
    10_000,
    'the prompt editor',
  )
  // The area text lands after the mask editor closes, later under a slow CPU.
  await driver.waitFor(
    `(document.querySelector(${JSON.stringify(PROMPT_SELECTOR)})?.innerText ?? '').includes(${JSON.stringify(placeholder)})`,
    30_000,
    'the mask area text',
  )

  const current = await driver.evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(PROMPT_SELECTOR)})]
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return element?.innerText ?? ''
  })()`)

  await replacePrompt(driver, current.replaceAll(placeholder, text))
}

/**
 * Clicks a settings chip and picks one radio option by its visible text prefix.
 */
export async function selectOption(driver, label, optionText) {
  await driver.evaluate(`(() => {
    const chip = window.__e2e.all('button').find((node) => {
      const ariaLabel = node.getAttribute('aria-label') ?? ''
      return (
        node.getClientRects().length > 0 &&
        node.closest('[inert]') === null &&
        ariaLabel.startsWith(${JSON.stringify(`${label}:`)})
      )
    })
    if (chip !== undefined) chip.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="radio"]').some((node) => {
      return (
        node.getClientRects().length > 0 &&
        node.closest('[inert]') === null &&
        node.innerText.trim().startsWith(${JSON.stringify(optionText)})
      )
    })`,
    OPTION_WAIT_MS,
    `the ${optionText} ${label} option`,
  )

  const selected = await driver.evaluate(`(() => {
    const option = window.__e2e.all('[role="radio"]').find((node) => {
      return (
        node.getClientRects().length > 0 &&
        node.closest('[inert]') === null &&
        node.innerText.trim().startsWith(${JSON.stringify(optionText)})
      )
    })
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!selected) {
    throw new Error(`No ${optionText} ${label} option`)
  }
}

export async function clickGenerate(driver) {
  const visible = `window.__e2e.all('button').filter((button) => button.getClientRects().length > 0 && /^GENERATE/i.test(button.innerText.trim()) && !button.disabled)`

  // Click inside the wait so a re-render cannot leave an undefined button.
  await driver.waitFor(
    `(() => {
      const button = ${visible}[0]
      if (button === undefined) return false
      button.click()
      return true
    })()`,
    60_000,
    'an enabled Generate button',
  )
}

/**
 * Waits for the selector and clicks it in the same page turn.
 * A missing element throws a named timeout instead of a TypeError.
 */
export async function clickWhenReady(driver, selector, timeoutMs = 30_000) {
  await driver.waitFor(
    `(() => {
      const element = document.querySelector(${JSON.stringify(selector)})
      if (element === null) return false
      element.click()
      return true
    })()`,
    timeoutMs,
    `the clickable element ${selector}`,
  )
}

export async function waitTitle(driver, expected, timeoutMs = 60_000) {
  await driver.waitFor(
    `document.title === ${JSON.stringify(expected)}`,
    timeoutMs,
    `the document title ${expected}`,
  )
}

export async function waitBodyText(driver, text, timeoutMs = 30_000) {
  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(text)})`,
    timeoutMs,
    `the text ${text}`,
  )
}

/**
 * Asserts the open Details popover keeps the raw error readable inside the viewport.
 */
export async function assertDetailsPopoverFits(params) {
  const { driver, rawText, label, boundarySelector } = params
  const info = await driver.evaluate(`(() => {
    const pre = [...document.querySelectorAll('pre')].find((node) => {
      return node.textContent.trim() === ${JSON.stringify(rawText)}
    })
    if (pre === undefined) return null
    const content = pre.closest('[data-align]')
    if (content === null) return null
    const rect = content.getBoundingClientRect()
    const copy = [...content.querySelectorAll('button')].find((node) => {
      return node.textContent.trim() === 'Copy'
    })
    const copyRect = copy?.getBoundingClientRect() ?? null
    const boundarySelector = ${JSON.stringify(boundarySelector ?? null)}
    const boundary = boundarySelector === null ? null : document.querySelector(boundarySelector)
    const boundaryRect = boundary?.getBoundingClientRect() ?? null
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      align: content.getAttribute('data-align'),
      text: pre.textContent,
      hasCopy: copy !== undefined && copyRect !== null && copyRect.width > 0 && copyRect.height > 0,
      boundaryRight: boundaryRect === null ? null : boundaryRect.right,
    }
  })()`)

  if (info === null) {
    throw new Error(`${label}: no open Details popover with raw text`)
  }

  if (info.align !== 'end') {
    throw new Error(`${label}: Details popover align is ${JSON.stringify(info.align)}`)
  }

  if (
    info.left < 0 ||
    info.top < 0 ||
    info.right > info.viewportWidth ||
    info.bottom > info.viewportHeight
  ) {
    throw new Error(`${label}: Details popover leaves the viewport ${JSON.stringify(info)}`)
  }

  if (info.boundaryRight !== null && info.right > info.boundaryRight + 0.5) {
    throw new Error(
      `${label}: Details popover overhangs its parent right edge ${JSON.stringify(info)}`,
    )
  }

  if (info.text.trim() !== rawText) {
    throw new Error(`${label}: raw error text was ${JSON.stringify(info.text)}`)
  }

  if (!info.hasCopy) {
    throw new Error(`${label}: Copy action is not visible in the Details popover`)
  }

  return info
}

export function titleWithCount(count) {
  if (count === 0) {
    return APP_TITLE
  }

  return `(${String(count)}) Generating \u00b7 ${APP_TITLE}`
}

export async function tileClick(driver, label, index = 0) {
  await driver.waitFor(
    `window.__e2e.all('[role="button"]').filter((node) => node.getAttribute('aria-label') === ${JSON.stringify(label)}).length > ${String(index)}`,
    30_000,
    `the ${label} tile at index ${String(index)}`,
  )

  const found = await driver.evaluate(`(() => {
    const tiles = window.__e2e.all('[role="button"]').filter((node) => node.getAttribute('aria-label') === ${JSON.stringify(label)})
    const tile = tiles[${String(index)}]
    if (tile === undefined) return false
    tile.click()
    return true
  })()`)

  if (!found) {
    throw new Error(`No ${label} tile at index ${String(index)}`)
  }
}

/** Clicks a visible control whose aria-label starts with the given text. */
export async function clickLabelPrefix(driver, prefix, index = 0) {
  const clicked = await driver.evaluate(`(() => {
    const nodes = window.__e2e.all('[aria-label]').filter((node) => (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(prefix)}))
    const node = nodes[${String(index)}]
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No control labelled ${prefix} at index ${String(index)}`)
  }
}

export async function countLabel(driver, label) {
  return driver.evaluate(`window.__e2e.all('[aria-label=${JSON.stringify(label)}]').length`)
}

/**
 * Waits for the picker surface opened by the prompt bar.
 */
export async function waitPicker(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Close picker"]')`,
    15_000,
    'the media picker',
  )
}

/**
 * Waits until Sonner removes every toast so proof captures stay clean.
 */
export async function waitForToastsToClear(driver) {
  await driver.waitFor(
    `document.querySelectorAll('[data-sonner-toast]').length === 0`,
    15_000,
    'the toasts to clear',
  )
}

/**
 * Suffix for proof captures. Only an explicit before flag writes pre-fix shots.
 */
export function proofPhase(argv = process.argv) {
  if (argv.includes('--proof-before')) {
    return 'before'
  }

  return 'after'
}

/**
 * Opens the image reference picker from the floating prompt bar.
 */
export async function openImagePicker(driver) {
  await driver.clickLabel('Add references')
  await waitPicker(driver)
}

/** Clicks one of the picker's static tabs by its visible label. */
export async function pickerTab(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const tabs = window.__e2e.all('button[aria-pressed]')
    const tab = tabs.find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (tab === undefined) return false
    tab.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No picker tab: ${label}`)
  }
}

/** Synthetic file drop or paste on the window, as the browser would deliver it. */
export async function dropFile(driver, name, type, bytes, isPaste = false) {
  await driver.evaluate(`(() => {
    const binary = atob(${JSON.stringify(bytes)})
    const buffer = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) buffer[index] = binary.charCodeAt(index)
    const file = new File([buffer], ${JSON.stringify(name)}, { type: ${JSON.stringify(type)} })
    const transfer = new DataTransfer()
    transfer.items.add(file)
    const event = new ${isPaste ? 'ClipboardEvent' : 'DragEvent'}(${JSON.stringify(isPaste ? 'paste' : 'drop')}, { bubbles: true, cancelable: true, dataTransfer: transfer, clipboardData: transfer })
    window.dispatchEvent(event)
  })()`)
}

/**
 * Drags one picker tile onto a drop target with real mouse events.
 */
export async function dragPickerTileToStage(driver, fromSelector, toSelector, fx = 0.5, fy = 0.5) {
  const rects = await driver.evaluate(`(() => {
    const from = document.querySelector(${JSON.stringify(fromSelector)})
    const to = document.querySelector(${JSON.stringify(toSelector)})
    if (from === null || to === null) return null
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    return {
      from: { x: a.left + a.width / 2, y: a.top + a.height / 2 },
      to: { x: b.left + b.width * ${String(fx)}, y: b.top + b.height * ${String(fy)} },
    }
  })()`)

  if (rects === null) {
    throw new Error(`No draggable tile ${fromSelector} or target ${toSelector}`)
  }

  const { from, to } = rects
  const steps = 8

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    clickCount: 1,
  })

  for (let index = 1; index <= steps; index += 1) {
    const x = from.x + ((to.x - from.x) * index) / steps
    const y = from.y + ((to.y - from.y) * index) / steps

    await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, buttons: 1 })
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'left',
    clickCount: 1,
  })
}

/** 1x1 PNG used for upload, drop and paste flows. */
export const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

/**
 * Clears persisted browser state for the given store names, then reloads.
 * The removal runs at the start of the next document so writes from the
 * outgoing document during the reload cannot restore a stale draft.
 */
export async function resetLocal(driver, names) {
  const source = `${JSON.stringify(names)}.forEach((name) => localStorage.removeItem(name))`
  const script = await driver.send('Page.addScriptToEvaluateOnNewDocument', { source })

  try {
    await driver.reload()
  } finally {
    await driver.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier })
  }

  await driver.waitFor(
    `window.__e2e.exists('[data-island]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after reset',
  )
}

/**
 * Waits for a control whose aria-label is exactly the given text.
 */
export async function waitForLabel(driver, label, timeout = 30_000) {
  await driver.waitFor(
    `window.__e2e.all('[aria-label]').some((node) => node.getAttribute('aria-label') === ${JSON.stringify(label)})`,
    timeout,
    `the ${label} control`,
  )
}

/**
 * Clicks a button inside the in-app confirm whose title contains `title`.
 * Waits for the dialog first, then presses `label` inside it.
 */
export async function confirmDialog(driver, title, label) {
  const hasDialog = `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes(${JSON.stringify(title)}))`

  await driver.waitFor(hasDialog, 15_000, `the ${title} confirm`)

  const clicked = await driver.evaluate(`(() => {
    const dialog = window.__e2e.all('[role="dialog"]').find((node) => node.innerText.includes(${JSON.stringify(title)}))
    const button = dialog === undefined ? undefined : [...dialog.querySelectorAll('button')].find((node) => node.innerText.trim() === ${JSON.stringify(label)})
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${title} confirm has no ${label} button`)
  }
}

/**
 * Double clicks one point through real CDP Input.
 */
export async function doubleClickAt(driver, x, y) {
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
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 2,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 2,
  })
}

/**
 * Double clicks the center of a selector.
 */
export async function doubleClick(driver, selector) {
  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

  if (rect === null) {
    throw new Error(`No element to double click: ${selector}`)
  }

  await doubleClickAt(driver, rect.x + rect.width / 2, rect.y + rect.height / 2)
}

/**
 * Text the current document selection holds.
 */
export function readSelection(driver) {
  return driver.evaluate(`window.getSelection()?.toString() ?? ''`)
}

/**
 * Sets the device pixel ratio and keeps the current CSS viewport size.
 */
export async function setDpr(driver, value) {
  const size = await driver.evaluate(`({ width: window.innerWidth, height: window.innerHeight })`)

  await driver.send('Emulation.setDeviceMetricsOverride', {
    width: size.width,
    height: size.height,
    deviceScaleFactor: value,
    mobile: false,
  })

  await driver.waitFor(`window.devicePixelRatio === ${value}`, 5000, `device pixel ratio ${value}`)
}

/**
 * Drops the device metrics override set by setDpr.
 */
export function clearDpr(driver) {
  return driver.send('Emulation.clearDeviceMetricsOverride')
}

/**
 * Saves a DPR 2 viewport screenshot and restores the DPR 1 viewport.
 */
export async function captureDpr2(params) {
  const { driver, width, height, name } = params

  await driver.setViewport(width, height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  const file = await driver.captureScreenshot(name)

  console.log(`# proof ${file}`)
  await driver.setViewport(width, height, 1)
  await driver.waitFor('window.devicePixelRatio === 1', 10_000, `the DPR 1 viewport for ${name}`)
  return file
}

/**
 * Clicks a button whose visible text starts with the given prefix.
 */
export async function clickButtonStart(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.trim().startsWith(${JSON.stringify(prefix)}))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No button starting with ${prefix}`)
  }
}

export const MASK_EDIT_REASON = 'The mask settings for this version are not available'

/**
 * Proves a disabled control explains why on hover and on keyboard focus.
 */
export async function assertReasonOnHoverAndFocus(driver, selector, reason, timeoutMs = 5_000) {
  const isVisible = `window.__e2e.all('[role="tooltip"]').some((node) => node.textContent.includes(${JSON.stringify(reason)}))`

  await driver.focus(selector)
  await driver.waitFor(isVisible, timeoutMs, `the reason tooltip on focus: ${reason}`)

  await driver.evaluate(
    `document.activeElement instanceof HTMLElement && document.activeElement.blur()`,
  )
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    timeoutMs,
    'the focus reason tooltip to close',
  )

  await driver.hover(selector)
  await driver.waitFor(isVisible, timeoutMs, `the reason tooltip on hover: ${reason}`)
}

const TOOLTIP_CENTER_TOLERANCE = 2
const TOOLTIP_GAP = 6
const TOOLTIP_GAP_TOLERANCE = 1

/**
 * Hovers the visible button and proves its tooltip sits above the button,
 * centred on it and inside the viewport.
 */
export async function assertTooltipAboveButton(params) {
  const { driver, selector, label, text = null } = params
  const buttonFinder = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => {
    return node.getClientRects().length > 0 && node.closest('[inert]') === null
  })`
  const point = await driver.evaluate(`(() => {
    const button = ${buttonFinder}
    if (button === undefined) return null
    const rect = button.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  })()`)

  if (point === null) {
    throw new Error(`${label}: the button ${selector} is missing`)
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => node.getClientRects().length > 0 && ${text === null ? 'true' : `node.innerText.includes(${JSON.stringify(text)})`})`,
    30_000,
    `${label} tooltip`,
  )
  const fit = await driver.evaluate(`(() => {
    const button = ${buttonFinder}
    const tip = window.__e2e.all('[role="tooltip"]').find((node) => {
      return node.getClientRects().length > 0 && ${text === null ? 'true' : `node.innerText.includes(${JSON.stringify(text)})`}
    })
    if (button === undefined || tip === undefined) return null
    const buttonRect = button.getBoundingClientRect()
    const tipRect = tip.getBoundingClientRect()
    return {
      button: { left: buttonRect.left, right: buttonRect.right, top: buttonRect.top, bottom: buttonRect.bottom, width: buttonRect.width, height: buttonRect.height },
      tooltip: { left: tipRect.left, right: tipRect.right, top: tipRect.top, bottom: tipRect.bottom, width: tipRect.width, height: tipRect.height },
      centerDelta: tipRect.left + tipRect.width / 2 - (buttonRect.left + buttonRect.width / 2),
      gap: buttonRect.top - tipRect.bottom,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      text: tip.innerText,
    }
  })()`)

  if (fit === null) {
    throw new Error(`${label}: the button or tooltip disappeared before measuring`)
  }

  if (
    fit.tooltip.left < 0 ||
    fit.tooltip.top < 0 ||
    fit.tooltip.right > fit.viewportWidth ||
    fit.tooltip.bottom > fit.viewportHeight
  ) {
    throw new Error(`${label}: tooltip leaves the viewport ${JSON.stringify(fit)}`)
  }

  if (Math.abs(fit.centerDelta) > TOOLTIP_CENTER_TOLERANCE) {
    throw new Error(`${label}: tooltip is not centred above the button ${JSON.stringify(fit)}`)
  }

  if (Math.abs(fit.gap - TOOLTIP_GAP) > TOOLTIP_GAP_TOLERANCE) {
    throw new Error(
      `${label}: tooltip gap above the button is ${String(fit.gap)}px not ${String(TOOLTIP_GAP)}px ${JSON.stringify(fit)}`,
    )
  }

  return fit
}
