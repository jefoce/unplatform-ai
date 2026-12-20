import { gotoTab, openApp, waitForToastsToClear } from '../lib/dom.mjs'

const WAIT_MS = 30_000

const QUALITY_CHIP_CLASS =
  'inline-flex items-center h-8 rounded-control glass-control font-semibold gap-1.5 shrink-0 px-2.5 text-sm/8 whitespace-nowrap hover:bg-hover-strong text-fg'
const PANEL_QUALITY_CHIP_CLASS =
  'flex min-w-0 flex-1 items-center gap-1 truncate rounded-control glass-control px-3 text-fg hover:bg-hover-strong h-[var(--control-md)] text-sm font-semibold'
const QUALITY_CHIP_ICON_CLASS = 'lucide lucide-sparkles lucide-stars'

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/options/**',
  'src/features/generator/panel/**',
  'src/features/image-generator/options/**',
  'src/features/shared/QualityOptionPopover.tsx',
  'src/ui/OptionPopover.tsx',
  'src/ui/Popover.tsx',
  'src/features/shared/GeneratePriceBlock.tsx',
  'src/features/generator/model/ModelPickerTrigger.tsx',
]

async function waitForSettledGenerate(driver, name) {
  await driver.waitFor(
    `(() => {
      const actions = [...document.querySelectorAll('[data-landmark="generate-action"]')]
      const action = actions.find((node) => {
        return node.getClientRects().length > 0 && node.querySelector('button') !== null
      })
      if (action === undefined) return false
      const button = action.querySelector('button')
      if (button === null || button.getAttribute('aria-busy') === 'true') return false
      const final = action.querySelector('[data-price-final]')
      const text = final?.textContent?.trim() ?? ''
      return /^(\\$|≈ \\$)/u.test(text)
    })()`,
    WAIT_MS,
    `the Generate price to settle before ${name}`,
  )
}

async function captureDpr2(context, driver, name, aliasName = null) {
  await waitForSettledGenerate(driver, name)
  await driver.setViewport(context.width, context.height, 2)
  await driver.waitFor('window.devicePixelRatio === 2', 10_000, `the DPR 2 viewport for ${name}`)
  await waitForToastsToClear(driver)
  console.log(`# screenshot ${await driver.captureScreenshot(`${name}-${String(context.width)}`)}`)

  if (aliasName !== null) {
    console.log(
      `# screenshot ${await driver.captureScreenshot(`${aliasName}-${String(context.width)}`)}`,
    )
  }

  await driver.setViewport(context.width, context.height, 1)
}

async function scrollPopoverToEnd(driver, marker) {
  const reading = await driver.evaluate(`(() => {
    const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')]
      .filter((wrapper) => {
        return wrapper.getClientRects().length > 0 &&
          wrapper.querySelector('button') !== null &&
          wrapper.innerText.includes(${JSON.stringify(marker)})
      })
    const wrapper = wrappers[wrappers.length - 1]
    if (wrapper === undefined) return { hasScroller: false, isScrolled: false }
    const content = wrapper.firstElementChild ?? wrapper
    const scrollables = [content, ...content.querySelectorAll('*')].filter((node) => {
      const style = getComputedStyle(node)
      return /(auto|scroll)/u.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1
    })
    let scrollTop = 0
    for (const node of scrollables) {
      node.scrollTop = node.scrollHeight
      scrollTop = Math.max(scrollTop, node.scrollTop)
    }
    return { hasScroller: scrollables.length > 0, isScrolled: scrollTop > 0 }
  })()`)

  return reading
}

async function waitForOptionInPopoverViewport(driver, marker, option) {
  await driver.waitFor(
    `(() => {
      const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')]
        .filter((wrapper) => {
          return wrapper.getClientRects().length > 0 &&
            wrapper.querySelector('button') !== null &&
            wrapper.innerText.includes(${JSON.stringify(marker)})
        })
      const wrapper = wrappers[wrappers.length - 1]
      if (wrapper === undefined) return false
      const content = wrapper.firstElementChild ?? wrapper
      const box = content.getBoundingClientRect()
      const button = [...content.querySelectorAll('button')].find((node) => {
        const text = node.innerText.trim()
        return text === ${JSON.stringify(option)} || text.startsWith(${JSON.stringify(`${option}\n`)}) ||
          text.startsWith(${JSON.stringify(`${option} `)})
      })
      if (button === undefined) return false
      const rect = button.getBoundingClientRect()
      const insideBox = rect.left >= box.left - 0.5 && rect.right <= box.right + 0.5 &&
        rect.top >= box.top - 0.5 && rect.bottom <= box.bottom + 0.5
      const insideViewport = rect.left >= 0 && rect.top >= 0 &&
        rect.right <= innerWidth && rect.bottom <= innerHeight &&
        box.left >= -0.5 && box.top >= -0.5 &&
        box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5
      return insideBox && insideViewport && rect.width > 0 && rect.height > 0
    })()`,
    WAIT_MS,
    `the ${option} option inside the ${marker} popover viewport`,
  )
}

function assertPopoverInViewport(label, info) {
  const { box, viewport } = info

  if (
    box.left < -0.5 ||
    box.top < -0.5 ||
    box.right > viewport.width + 0.5 ||
    box.bottom > viewport.height + 0.5
  ) {
    throw new Error(`${label}: the popover is outside the viewport ${JSON.stringify(info)}`)
  }
}

async function assertSelectedControlText(driver, selector, expected, label) {
  const reading = await driver.evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)})
    if (button === null) return null
    const box = button.getBoundingClientRect()
    const textNodes = [...button.childNodes].filter((node) => {
      return node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== ''
    })
    const rects = textNodes.map((node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      const rect = range.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    })
    const text = textNodes.map((node) => node.textContent ?? '').join('').trim()
    const textRect = rects.length === 0 ? null : {
      left: Math.min(...rects.map((rect) => rect.left)),
      right: Math.max(...rects.map((rect) => rect.right)),
      top: Math.min(...rects.map((rect) => rect.top)),
      bottom: Math.max(...rects.map((rect) => rect.bottom)),
    }
    const chevron = button.querySelector('svg')
    const chevronRect = chevron === null ? null : (() => {
      const rect = chevron.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    })()
    return {
      text,
      clientWidth: button.clientWidth,
      scrollWidth: button.scrollWidth,
      box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      textRect,
      chevronRect,
    }
  })()`)

  if (reading === null) {
    throw new Error(`${label}: the control is missing`)
  }

  if (reading.text !== expected) {
    throw new Error(
      `${label}: expected ${JSON.stringify(expected)} on the control, saw ${JSON.stringify(reading.text)}`,
    )
  }

  if (reading.scrollWidth > reading.clientWidth + 0.5) {
    throw new Error(`${label}: the control clips its text ${JSON.stringify(reading)}`)
  }

  if (reading.textRect === null || reading.textRect.right <= reading.textRect.left) {
    throw new Error(`${label}: the selected value text is not visible ${JSON.stringify(reading)}`)
  }

  const insideBox = (rect) => {
    return (
      rect.left >= reading.box.left &&
      rect.right <= reading.box.right &&
      rect.top >= reading.box.top &&
      rect.bottom <= reading.box.bottom
    )
  }

  if (!insideBox(reading.textRect)) {
    throw new Error(`${label}: the text falls outside the control ${JSON.stringify(reading)}`)
  }

  if (reading.chevronRect !== null && !insideBox(reading.chevronRect)) {
    throw new Error(`${label}: the chevron falls outside the control ${JSON.stringify(reading)}`)
  }
}

async function readQualityChip(driver, selector) {
  return driver.evaluate(`(() => {
    const trigger = document.querySelector(${JSON.stringify(selector)})
    if (trigger === null) return null
    const box = trigger.getBoundingClientRect()
    const icon = trigger.querySelector('svg')
    const iconBox = icon === null ? null : icon.getBoundingClientRect()
    const iconStyle = icon === null ? null : getComputedStyle(icon)
    const valueNodes = [...trigger.childNodes].filter((node) => {
      return node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== ''
    })
    const valueRects = valueNodes.map((node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      const rect = range.getBoundingClientRect()
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    })
    const row = trigger.closest('[data-settings-row]') ?? trigger.closest('[data-image-prompt-bar]')
    const rowBox = row === null ? null : row.getBoundingClientRect()
    const triggerStyle = getComputedStyle(trigger)
    const valueRect = valueRects.length === 0 ? null : {
      left: Math.min(...valueRects.map((rect) => rect.left)),
      right: Math.max(...valueRects.map((rect) => rect.right)),
      top: Math.min(...valueRects.map((rect) => rect.top)),
      bottom: Math.max(...valueRects.map((rect) => rect.bottom)),
    }
    return {
      tag: trigger.tagName.toLowerCase(),
      type: trigger.getAttribute('type'),
      className: trigger.className,
      ariaLabel: trigger.getAttribute('aria-label'),
      text: trigger.textContent ?? '',
      innerText: trigger.innerText.trim(),
      value: valueNodes.map((node) => node.textContent ?? '').join('').trim(),
      valueRect,
      box: {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
      },
      rowBox: rowBox === null ? null : {
        left: rowBox.left,
        right: rowBox.right,
        top: rowBox.top,
        bottom: rowBox.bottom,
      },
      clientWidth: trigger.clientWidth,
      scrollWidth: trigger.scrollWidth,
      overflow: triggerStyle.overflow,
      children: [...trigger.children].map((child) => child.tagName.toLowerCase()),
      icon: icon === null ? null : {
        tag: icon.tagName.toLowerCase(),
        className: icon.getAttribute('class'),
        outerHTML: icon.outerHTML,
        ariaHidden: icon.getAttribute('aria-hidden'),
        stroke: icon.getAttribute('stroke'),
        widthAttr: icon.getAttribute('width'),
        heightAttr: icon.getAttribute('height'),
        width: iconBox.width,
        height: iconBox.height,
        left: iconBox.left,
        right: iconBox.right,
        top: iconBox.top,
        bottom: iconBox.bottom,
        visibility: iconStyle.visibility,
        opacity: Number(iconStyle.opacity),
        display: iconStyle.display,
        computedStroke: iconStyle.stroke,
        computedFill: iconStyle.fill,
        wrapperClass: icon.parentElement?.getAttribute('class') ?? null,
      },
    }
  })()`)
}

function rectInside(inner, outer) {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  )
}

async function assertQualityChip(driver, selector, expectedLabel, expectedValue, label) {
  const chip = await readQualityChip(driver, selector)
  const expectedClass = selector.startsWith('[data-settings-row]')
    ? PANEL_QUALITY_CHIP_CLASS
    : QUALITY_CHIP_CLASS

  if (chip === null) {
    throw new Error(`${label}: the quality chip is missing at ${selector}`)
  }

  if (chip.tag !== 'button' || chip.type !== 'button') {
    throw new Error(`${label}: expected a button quality chip ${JSON.stringify(chip)}`)
  }

  if (chip.className !== expectedClass) {
    throw new Error(
      `${label}: quality chip classes ${JSON.stringify(chip.className)}, expected ${JSON.stringify(expectedClass)}`,
    )
  }

  if (chip.ariaLabel !== expectedLabel) {
    throw new Error(
      `${label}: quality chip aria-label ${JSON.stringify(chip.ariaLabel)}, expected ${JSON.stringify(expectedLabel)}`,
    )
  }

  if (
    chip.value !== expectedValue ||
    chip.innerText !== expectedValue ||
    chip.text !== expectedValue
  ) {
    throw new Error(
      `${label}: quality chip shows ${JSON.stringify({ text: chip.text, innerText: chip.innerText, value: chip.value })}, expected ${JSON.stringify(expectedValue)}`,
    )
  }

  if (chip.children.join(',') !== 'span' || chip.box.width <= 0 || chip.box.height <= 0) {
    throw new Error(`${label}: quality chip has unexpected children or box ${JSON.stringify(chip)}`)
  }

  if (chip.scrollWidth > chip.clientWidth + 0.5) {
    throw new Error(`${label}: quality chip clips horizontally ${JSON.stringify(chip)}`)
  }

  if (chip.rowBox === null || !rectInside(chip.box, chip.rowBox)) {
    throw new Error(`${label}: quality chip sits outside its row ${JSON.stringify(chip)}`)
  }

  const { icon } = chip

  if (icon === null || icon.tag !== 'svg' || icon.className !== QUALITY_CHIP_ICON_CLASS) {
    throw new Error(`${label}: quality chip Sparkles icon is missing ${JSON.stringify(icon)}`)
  }

  if (icon.ariaHidden !== 'true' || icon.stroke !== 'currentColor') {
    throw new Error(
      `${label}: Sparkles icon is not decorative currentColor ${JSON.stringify(icon)}`,
    )
  }

  if (icon.widthAttr !== '14' || icon.heightAttr !== '14') {
    throw new Error(`${label}: Sparkles icon size attrs are wrong ${JSON.stringify(icon)}`)
  }

  if (
    Math.abs(icon.width - 14) > 0.5 ||
    Math.abs(icon.height - 14) > 0.5 ||
    icon.visibility !== 'visible' ||
    icon.display === 'none' ||
    icon.opacity < 0.99 ||
    icon.computedStroke === 'none' ||
    icon.computedStroke === 'rgba(0, 0, 0, 0)'
  ) {
    throw new Error(
      `${label}: Sparkles icon is not visible with currentColor ${JSON.stringify(icon)}`,
    )
  }

  if (
    icon.wrapperClass === null ||
    !['flex', 'size-4', 'shrink-0', 'items-center', 'justify-center'].every((token) => {
      return icon.wrapperClass.split(/\s+/u).includes(token)
    })
  ) {
    throw new Error(`${label}: Sparkles icon wrapper classes are wrong ${JSON.stringify(icon)}`)
  }

  if (
    !rectInside(icon, chip.box) ||
    chip.valueRect === null ||
    !rectInside(chip.valueRect, chip.box)
  ) {
    throw new Error(`${label}: quality chip content is clipped ${JSON.stringify(chip)}`)
  }

  return chip
}

async function clickAriaPrefix(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('button').find((item) => {
      const label = item.getAttribute('aria-label') ?? ''
      return label.startsWith(${JSON.stringify(prefix)}) && item.getClientRects().length > 0
    })
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible control starts with ${JSON.stringify(prefix)}`)
  }
}

async function waitForPopover(driver, marker) {
  await driver.waitFor(
    `[...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 &&
        wrapper.querySelector('button') !== null &&
        wrapper.innerText.includes(${JSON.stringify(marker)})
    })`,
    WAIT_MS,
    `the popover containing ${JSON.stringify(marker)}`,
  )
}

async function closePopover(driver, triggerPrefix, marker) {
  await clickAriaPrefix(driver, triggerPrefix)
  await driver.waitFor(
    `![...document.querySelectorAll('[data-radix-popper-content-wrapper]')].some((wrapper) => {
      return wrapper.getClientRects().length > 0 &&
        wrapper.querySelector('button') !== null &&
        wrapper.innerText.includes(${JSON.stringify(marker)})
    })`,
    WAIT_MS,
    `the popover containing ${JSON.stringify(marker)} to close`,
  )

  // Radix restores focus in a timeout, which would close the next popover.
  await driver.waitFor(
    `(() => {
      const active = document.activeElement
      return active instanceof HTMLElement &&
        (active.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(triggerPrefix)})
    })()`,
    WAIT_MS,
    `the popover containing ${JSON.stringify(marker)} to refocus its trigger`,
  )
}

function optionFound(texts, option, isPrefix) {
  return texts.some((text) => {
    if (isPrefix) {
      return text === option || text.startsWith(`${option} `) || text.startsWith(`${option}\n`)
    }

    return text === option
  })
}

async function readPopover(driver, marker) {
  return driver.evaluate(`(() => {
    const wrappers = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')]
      .filter((wrapper) => {
        return wrapper.getClientRects().length > 0 &&
          wrapper.querySelector('button') !== null &&
          wrapper.innerText.includes(${JSON.stringify(marker)})
      })
    const wrapper = wrappers[wrappers.length - 1]
    if (wrapper === undefined) return { missing: true }
    const content = wrapper.firstElementChild ?? wrapper
    const box = content.getBoundingClientRect()
    const buttons = [...content.querySelectorAll('button')]
    const texts = buttons.map((button) => button.innerText.trim())
    const allButtonsFit = buttons.every((button) => {
      const rect = button.getBoundingClientRect()
      return rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 &&
        rect.left >= box.left - 1 && rect.right <= box.right + 1
    })
    const scrollables = [content, ...content.querySelectorAll('*')].filter((node) => {
      const style = getComputedStyle(node)
      return /(auto|scroll)/u.test(style.overflowY)
    })
    const sliders = [...content.querySelectorAll('[role="slider"]')].map((slider) => {
      return {
        min: slider.getAttribute('aria-valuemin'),
        max: slider.getAttribute('aria-valuemax'),
        now: slider.getAttribute('aria-valuenow'),
      }
    })
    const groups = [...content.querySelectorAll('[role="radiogroup"]')].map((group) => {
      return {
        label: group.getAttribute('aria-label'),
        buttons: [...group.querySelectorAll('button[role="radio"]')].map((button) => {
          return button.innerText.trim()
        }),
      }
    })
    return {
      box: { left: box.left, top: box.top, right: box.right, bottom: box.bottom },
      viewport: { width: innerWidth, height: innerHeight },
      texts,
      groups,
      allButtonsFit,
      scrollable: scrollables.some((node) => {
        return node.scrollHeight > node.clientHeight + 1
      }),
      scrollHeight: Math.max(0, ...scrollables.map((node) => {
        return node.scrollHeight
      })),
      clientHeight: Math.max(0, ...scrollables.map((node) => {
        return node.clientHeight
      })),
      sliders,
    }
  })()`)
}

async function assertPopover(context, params) {
  const {
    driver,
    name,
    aliasName = null,
    marker,
    label,
    triggerPrefix,
    options = [],
    rejected = [],
    optionCount = null,
    radioGroup = null,
    expectVisible = true,
    expectScrollable = false,
    slider = null,
    isPrefix = false,
    isScrollToEnd = false,
    endOptions = [],
    endName = null,
  } = params

  await clickAriaPrefix(driver, triggerPrefix)
  await waitForPopover(driver, marker)

  const info = await readPopover(driver, marker)

  if (info.missing === true) {
    throw new Error(`${label}: the popover was not found`)
  }

  assertPopoverInViewport(label, info)

  const optionTexts = info.texts

  if (radioGroup !== null && optionCount !== null && optionTexts.length !== optionCount) {
    throw new Error(
      `${label}: expected ${String(optionCount)} options, got ${String(optionTexts.length)}`,
    )
  }

  for (const option of options) {
    if (!optionFound(optionTexts, option, isPrefix)) {
      throw new Error(
        `${label}: missing option ${JSON.stringify(option)} in ${JSON.stringify(optionTexts)}`,
      )
    }
  }

  for (const option of rejected) {
    if (optionFound(optionTexts, option, isPrefix)) {
      throw new Error(
        `${label}: unexpected option ${JSON.stringify(option)} in ${JSON.stringify(optionTexts)}`,
      )
    }
  }

  if (expectVisible && !info.allButtonsFit) {
    throw new Error(`${label}: an option button is clipped ${JSON.stringify(info)}`)
  }

  if (expectScrollable) {
    if (!info.scrollable && !info.allButtonsFit) {
      throw new Error(`${label}: the popover neither scrolls nor fits ${JSON.stringify(info)}`)
    }
  }

  if (slider !== null) {
    const control = info.sliders[0]

    if (control === undefined) {
      throw new Error(`${label}: the slider is missing ${JSON.stringify(info)}`)
    }

    if (Number(control.min) !== slider.min || Number(control.max) !== slider.max) {
      throw new Error(
        `${label}: slider range ${JSON.stringify(control)}, wanted ${JSON.stringify(slider)}`,
      )
    }
  }

  await captureDpr2(context, driver, name, aliasName)

  if (isScrollToEnd) {
    if (endName === null) {
      throw new Error(`${label}: the scroll end proof name is missing`)
    }

    const scroll = await scrollPopoverToEnd(driver, marker)

    if (!scroll.isScrolled && !info.allButtonsFit) {
      throw new Error(`${label}: the popover did not scroll to the end`)
    }

    for (const option of endOptions) {
      await waitForOptionInPopoverViewport(driver, marker, option)
    }

    const endInfo = await readPopover(driver, marker)

    if (endInfo.missing === true) {
      throw new Error(`${label}: the popover closed while scrolling`)
    }

    assertPopoverInViewport(`${label} scrolled`, endInfo)
    await captureDpr2(context, driver, endName)
  }

  await closePopover(driver, triggerPrefix, marker)
}

async function selectModel(context, kind, id) {
  const { driver } = context
  const trigger = `[data-demo-model-trigger="${kind}"]`

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(trigger)})`,
    WAIT_MS,
    `${kind} model chip`,
  )
  await driver.click(trigger)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${kind} model picker`,
  )
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    WAIT_MS,
    `${id} model row`,
  )
  const clicked = await driver.evaluate(`(() => {
    const row = document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]')
    if (row === null) return false
    row.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`Could not select model ${id}`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    `${id} picker to close`,
  )
}

async function readAudioChip(driver) {
  return driver.evaluate(`(() => {
    const chip = document.querySelector('[data-prompt-chip="audio"]')
    if (chip === null) return null
    return {
      disabled: chip.disabled === true,
      label: chip.getAttribute('aria-label'),
      pressed: chip.getAttribute('aria-pressed'),
      text: chip.innerText.trim(),
    }
  })()`)
}

async function assertFixedAudio(driver, label) {
  const audio = await readAudioChip(driver)

  if (
    audio === null ||
    !audio.disabled ||
    audio.pressed !== 'true' ||
    audio.text !== 'On' ||
    audio.label !== 'Audio on'
  ) {
    throw new Error(`${label}: audio should be a fixed on chip, read ${JSON.stringify(audio)}`)
  }
}

async function assertToggleAudio(driver, label) {
  const audio = await readAudioChip(driver)

  if (audio === null || audio.disabled || audio.pressed === null) {
    throw new Error(`${label}: audio should be a toggle chip, read ${JSON.stringify(audio)}`)
  }

  const expectedText = audio.pressed === 'true' ? 'On' : 'Off'
  const expectedLabel = audio.pressed === 'true' ? 'Audio on' : 'Audio off'

  if (audio.text !== expectedText || audio.label !== expectedLabel) {
    throw new Error(`${label}: audio toggle text was ${JSON.stringify(audio)}`)
  }
}

async function assertSeedAbsent(driver, label) {
  const present = await driver.evaluate(`window.__e2e.exists('[data-prompt-chip="seed"]')`)

  if (present) {
    throw new Error(`${label}: the seed control should be absent`)
  }
}

async function selectVideoModel(context, id) {
  await selectModel(context, 'video', id)
}

async function selectImageModel(context, id) {
  await selectModel(context, 'image', id)
}

async function checkFluxVideo(context) {
  const { driver } = context
  const label = 'flux-3-1-video'

  await selectVideoModel(context, 'flux-3-1-video')
  await assertQualityChip(
    driver,
    '[data-settings-row] button[aria-label^="Quality:"]',
    'Quality: High',
    'High',
    `${label} quality`,
  )

  await assertPopover(context, {
    driver,
    name: 'options-video-flux-3-1-video-quality',
    aliasName: 'options-quality-chip-video',
    marker: 'Quality',
    label: `${label} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Low', 'High'],
    optionCount: 2,
  })
  await assertPopover(context, {
    driver,
    name: 'options-video-flux-3-1-video-aspect',
    marker: '2:1',
    label: `${label} aspect`,
    triggerPrefix: 'Aspect ratio',
    options: ['2:1', '9:21'],
    rejected: [],
  })
  await assertPopover(context, {
    driver,
    name: 'options-video-flux-3-1-video-duration',
    marker: 'Duration',
    label: `${label} duration`,
    triggerPrefix: 'Duration ',
    options: ['5s', '10s', '15s', '20s'],
    slider: { min: 5, max: 20 },
  })
  await assertFixedAudio(driver, label)
  await assertSeedAbsent(driver, label)

  await driver.clickText('Frames')
  await driver.waitFor(
    `window.__e2e.exists('[data-frame-slot-trigger]')`,
    WAIT_MS,
    `${label} frame slot`,
  )
  const frameText = await driver.evaluate(`(() => {
    return [...document.querySelectorAll('[data-frame-slot-trigger]')].map((node) => {
      return node.innerText.trim()
    }).join(' ')
  })()`)

  if (!frameText.includes('Start frame') || frameText.includes('End frame')) {
    throw new Error(`${label}: end frame slot should be absent, saw ${JSON.stringify(frameText)}`)
  }

  await captureDpr2(context, driver, 'options-video-flux-3-1-video-frames')
}

async function checkSeedance25(context) {
  await selectVideoModel(context, 'seedance-2.5')
  await assertPopover(context, {
    driver: context.driver,
    name: 'options-video-seedance-2-5-resolution',
    marker: '1080p',
    label: 'seedance-2.5 resolution',
    triggerPrefix: 'Resolution ',
    options: ['1080p'],
    isPrefix: true,
  })
}

async function checkSeedanceMini(context) {
  await selectVideoModel(context, 'seedance-2.0-mini')
  await assertPopover(context, {
    driver: context.driver,
    name: 'options-video-seedance-2-0-mini-aspect',
    marker: '9:21',
    label: 'seedance-2.0-mini aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['9:21'],
  })
}

async function checkGeminiOmni(context) {
  const { driver } = context

  await selectVideoModel(context, 'gemini-omni-1.2-flash')
  await assertPopover(context, {
    driver,
    name: 'options-video-gemini-omni-resolution',
    marker: '360p',
    label: 'gemini-omni resolution',
    triggerPrefix: 'Resolution ',
    options: ['360p', '720p', '1080p', '4K'],
    rejected: ['480p', '2K'],
    isPrefix: true,
  })
  await assertPopover(context, {
    driver,
    name: 'options-video-gemini-omni-duration',
    marker: 'Duration',
    label: 'gemini-omni duration',
    triggerPrefix: 'Duration ',
    options: ['3s', '15s'],
  })
  await assertFixedAudio(driver, 'gemini-omni')
}

async function checkMinimaxVideo(context) {
  const { driver } = context

  await selectVideoModel(context, 'minimax-h3')
  await waitForToastsToClear(driver)
  await assertSelectedControlText(
    driver,
    '[data-settings-row] button[aria-label^="Resolution "]',
    '2K',
    'minimax-h3 resolution control',
  )
  await assertPopover(context, {
    driver,
    name: 'options-video-minimax-h3-resolution',
    marker: '2K',
    label: 'minimax-h3 resolution',
    triggerPrefix: 'Resolution ',
    options: ['2K'],
    rejected: ['480p', '720p', '1080p', '4K'],
    isPrefix: true,
  })
  await assertPopover(context, {
    driver,
    name: 'options-video-minimax-h3-aspect',
    marker: '21:9',
    label: 'minimax-h3 aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['21:9'],
  })
  await assertPopover(context, {
    driver,
    name: 'options-video-minimax-h3-duration',
    marker: 'Duration',
    label: 'minimax-h3 duration',
    triggerPrefix: 'Duration ',
    options: ['5s', '10s', '15s'],
    rejected: ['2s', '30s'],
    slider: { min: 5, max: 15 },
  })
  await assertSeedAbsent(driver, 'minimax-h3')
  await assertToggleAudio(driver, 'minimax-h3')
}

async function checkWanVideo(context) {
  const { driver } = context

  await selectVideoModel(context, 'wan-3.0')
  await assertPopover(context, {
    driver,
    name: 'options-video-wan-3-0-aspect',
    marker: '21:9',
    label: 'wan-3.0 aspect',
    triggerPrefix: 'Aspect ratio',
    options: ['21:9'],
  })
  await assertToggleAudio(driver, 'wan-3.0')
}

async function checkGptImage26(context, id) {
  const { driver } = context

  await selectImageModel(context, id)
  await assertQualityChip(
    driver,
    '[data-image-prompt-bar] button[aria-label^="Quality:"]',
    'Quality: Auto',
    'Auto',
    `${id} quality`,
  )
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-quality`,
    aliasName: id === 'gpt-image-2.6-flare' ? 'options-quality-chip-image' : null,
    marker: 'Quality',
    label: `${id} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Auto', 'Low', 'Medium', 'High', 'Extra High', 'Max'],
    optionCount: 6,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-aspect`,
    marker: '3:1',
    label: `${id} aspect`,
    triggerPrefix: 'Aspect:',
    radioGroup: 'Aspect',
    options: ['3:1', '1:3'],
    optionCount: 15,
    expectVisible: false,
    expectScrollable: true,
    isScrollToEnd: true,
    endOptions: ['3:1', '1:3'],
    endName: `options-image-${id}-aspect-end`,
  })
}

async function checkGeminiNanoBanana3(context) {
  const { driver } = context
  const id = 'gemini-nano-banana-3'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '8K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['8K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
    isScrollToEnd: true,
    endOptions: ['8K'],
    endName: `options-image-${id}-resolution-end`,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
}

async function checkMinimaxImage(context) {
  const { driver } = context
  const id = 'minimax-h3-image'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '4K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['4K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-aspect`,
    marker: 'Auto',
    label: `${id} aspect`,
    triggerPrefix: 'Aspect:',
    radioGroup: 'Aspect',
    options: ['Auto'],
    optionCount: 24,
    expectVisible: false,
    expectScrollable: true,
    isScrollToEnd: true,
    endOptions: ['Auto'],
    endName: `options-image-${id}-aspect-end`,
  })
}

async function checkSeedream55(context) {
  const { driver } = context
  const id = 'seedream-5-5'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
  await assertSeedAbsent(driver, id)
}

async function checkSeedreamFlash(context) {
  const { driver } = context
  const id = 'seedream-5-0-flash'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertSeedAbsent(driver, id)
}

async function checkSeedreamPro(context) {
  const { driver } = context
  const id = 'seedream-5-0-pro'

  await selectImageModel(context, id)
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '1.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['1.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-background`,
    marker: 'Background',
    label: `${id} background`,
    triggerPrefix: 'Background:',
    radioGroup: 'Background',
    options: ['Auto', 'Transparent', 'Opaque'],
    optionCount: 3,
  })
}

async function checkFluxImage31(context) {
  const { driver } = context
  const id = 'flux-3-1-image'

  await selectImageModel(context, id)
  await assertQualityChip(
    driver,
    '[data-image-prompt-bar] button[aria-label^="Quality:"]',
    'Quality: High',
    'High',
    `${id} quality`,
  )

  await assertPopover(context, {
    driver,
    name: `options-image-${id}-resolution`,
    marker: '2.5K',
    label: `${id} resolution`,
    triggerPrefix: 'Resolution:',
    radioGroup: 'Resolution',
    options: ['2.5K', '3.5K'],
    isPrefix: true,
    expectVisible: false,
    expectScrollable: true,
    isScrollToEnd: true,
    endOptions: ['2.5K', '3.5K'],
    endName: `options-image-${id}-resolution-end`,
  })
  await assertPopover(context, {
    driver,
    name: `options-image-${id}-quality`,
    marker: 'Quality',
    label: `${id} quality`,
    triggerPrefix: 'Quality:',
    radioGroup: 'Quality',
    options: ['Low', 'High'],
    optionCount: 2,
  })
}

async function videoOptionsCase(context) {
  await openApp(context)
  await gotoTab(context.driver, 'Video')
  await checkFluxVideo(context)
  await checkSeedance25(context)
  await checkSeedanceMini(context)
  await checkGeminiOmni(context)
  await checkMinimaxVideo(context)
  await checkWanVideo(context)
}

async function imageOptionsCase(context) {
  await openApp(context)
  await gotoTab(context.driver, 'Image')
  await checkGptImage26(context, 'gpt-image-2.6-flare')
  await checkGptImage26(context, 'gpt-image-2.6-sunburst')
  await checkGeminiNanoBanana3(context)
  await checkMinimaxImage(context)
  await checkSeedream55(context)
  await checkSeedreamFlash(context)
  await checkSeedreamPro(context)
  await checkFluxImage31(context)
}

export const modelOptionCases = [
  {
    name: 'options/video-all',
    run: videoOptionsCase,
    needsSeed: false,
  },
  {
    name: 'options/image-all',
    run: imageOptionsCase,
    needsSeed: false,
  },
]
