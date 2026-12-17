import { clickLabelPrefix, gotoTab, openApp, resetLocal, setView } from '../lib/dom.mjs'
import { appliedGlassLevel, expectedSurfaceAlpha, readIsLinux } from '../lib/glass-platform.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const GLASS_STORE = STORAGE_KEYS.glassLevel
const MAX_BLUR_SURFACES = 6
const LINUX_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36'

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function glassFrameExpression() {
  return `(() => {
    const filterOf = (el) => {
      const style = getComputedStyle(el)
      return (style.backdropFilter || style.webkitBackdropFilter || 'none').trim()
    }
    const hasBlur = (el) => {
      const value = filterOf(el)
      return value !== '' && value !== 'none'
    }
    const isVisible = (el) => {
      const style = getComputedStyle(el)
      return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0' && el.getClientRects().length > 0
    }
    const all = [...document.querySelectorAll('*')]
    const blurred = all.filter(hasBlur)
    const visible = blurred.filter(isVisible)
    const inGrid = blurred.filter((el) => {
      return el.closest('[data-landmark="feed-grid"], [data-landmark="history-tile"]') !== null
    })
    const inPicker = blurred.filter((el) => {
      return el.closest('[data-landmark="picker-content"]') !== null
    })
    const describe = (el) => {
      return {
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === 'string' ? el.className : '',
        filter: filterOf(el),
      }
    }
    return {
      level: document.documentElement.dataset.glass ?? null,
      os: document.documentElement.dataset.os ?? null,
      total: blurred.length,
      visible: visible.length,
      inGrid: inGrid.length,
      inPicker: inPicker.length,
      blurred: visible.map(describe),
    }
  })()`
}

function solidOverlayExpression() {
  return `(() => {
    const hex = getComputedStyle(document.documentElement).getPropertyValue('--color-solid-overlay').trim()
    const value = Number.parseInt(hex.slice(1), 16)
    return 'rgb(' + ((value >> 16) & 255) + ', ' + ((value >> 8) & 255) + ', ' + (value & 255) + ')'
  })()`
}

function surfaceStyleExpression() {
  return `(() => {
    const el = document.querySelector('[data-landmark="prompt-bar-surface"]')
    if (el === null) return null
    const style = getComputedStyle(el)
    return {
      hasGlass: el.classList.contains('glass'),
      background: style.backgroundColor,
      filter: (style.backdropFilter || style.webkitBackdropFilter || 'none').trim(),
    }
  })()`
}

async function readGlassFrame(driver) {
  return driver.evaluate(glassFrameExpression())
}

function logFrame(label, frame) {
  console.log(
    `glass/${label}: visible=${String(frame.visible)} total=${String(frame.total)} inGrid=${String(frame.inGrid)} inPicker=${String(frame.inPicker)}`,
  )
}

async function waitGlassLevel(driver, level) {
  await driver.waitFor(
    `document.documentElement.dataset.glass === ${JSON.stringify(level)}`,
    10_000,
    `data-glass ${level}`,
  )
}

async function setStoredGlass(driver, level) {
  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(GLASS_STORE)}, JSON.stringify({ state: { level: ${JSON.stringify(level)} }, version: 0 }))`,
  )
  await driver.reload()
  await driver.waitFor(
    `window.__e2e.exists('[data-surface]') || window.__e2e.exists('[data-generator-panel]')`,
    30_000,
    'the app after setting glass',
  )
}

async function openImageGrid(context) {
  const { driver } = context
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="history-tile"]')`,
    15_000,
    'the history tile',
  )
}

function alphaOf(color) {
  const match = /rgba?\(([^)]+)\)/.exec(color)
  if (match === null) {
    return 1
  }

  const parts = match[1].split(',').map((part) => {
    return part.trim()
  })

  return parts.length === 4 ? Number(parts[3]) : 1
}

async function defaultFull(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await driver.send('Emulation.setEmulatedMedia', { features: [] })
  await openApp(context)
  await resetLocal(driver, [GLASS_STORE])
  await openImageGrid(context)

  const isLinux = await readIsLinux(driver)

  await waitGlassLevel(driver, appliedGlassLevel('full', isLinux))

  const frame = await readGlassFrame(driver)
  logFrame('full', frame)

  if (isLinux) {
    // Linux clamps Full to Light and paints an opaque solid.
    assert(frame.total === 0, `Linux Full clamp has ${String(frame.total)} blur surfaces`)
    assert(frame.inGrid === 0, `Linux clamp has ${String(frame.inGrid)} blurred grid elements`)

    const surface = await driver.evaluate(surfaceStyleExpression())
    const solid = await driver.evaluate(solidOverlayExpression())
    assert(surface !== null, 'No workspace surface')
    assert(surface.filter === 'none', `Linux clamp surface filter is ${surface.filter}`)
    assert(surface.background === solid, `Linux clamp surface is ${surface.background}`)

    return
  }

  assert(frame.total > 0, 'Full shows no backdrop-filter surfaces')
  assert(frame.inGrid === 0, `Full has ${String(frame.inGrid)} blurred grid elements`)

  const surface = await driver.evaluate(surfaceStyleExpression())
  assert(surface !== null, 'No workspace surface')
  assert(surface.hasGlass === true, 'The surface does not use the glass utility')
  assert(surface.filter.includes('blur'), `Full surface filter is ${surface.filter}`)
}

async function lightTint(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await driver.send('Emulation.setEmulatedMedia', { features: [] })
  await openApp(context)
  await setStoredGlass(driver, 'light')
  await openImageGrid(context)

  const isLinux = await readIsLinux(driver)

  await waitGlassLevel(driver, 'light')

  const frame = await readGlassFrame(driver)
  logFrame('light', frame)
  assert(frame.total === 0, `Light has ${String(frame.total)} backdrop-filter surfaces`)
  assert(frame.inGrid === 0, `Light has ${String(frame.inGrid)} blurred grid elements`)

  const surface = await driver.evaluate(surfaceStyleExpression())
  assert(surface !== null, 'No workspace surface')
  assert(
    surface.filter === 'none' || surface.filter === '',
    `Light surface filter is ${surface.filter}`,
  )

  const expectedAlpha = expectedSurfaceAlpha('light', isLinux)
  const alpha = alphaOf(surface.background)
  assert(
    alpha.toFixed(2) === expectedAlpha.toFixed(2),
    `Light surface alpha is ${String(alpha)}, expected ${expectedAlpha.toFixed(2)} with no blur`,
  )
}

async function fullBlurBudget(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await driver.send('Emulation.setEmulatedMedia', { features: [] })
  await openApp(context)
  await setStoredGlass(driver, 'full')
  await openImageGrid(context)

  const isLinux = await readIsLinux(driver)

  await waitGlassLevel(driver, appliedGlassLevel('full', isLinux))

  const frame = await readGlassFrame(driver)
  logFrame('full', frame)

  if (isLinux) {
    // Linux clamps Full to Light, so the budget is zero blurred surfaces.
    assert(frame.visible === 0, `Linux clamp shows ${String(frame.visible)} blur surfaces`)
    assert(frame.inGrid === 0, `Linux clamp has ${String(frame.inGrid)} blurred grid elements`)

    const surface = await driver.evaluate(surfaceStyleExpression())
    const solid = await driver.evaluate(solidOverlayExpression())
    assert(surface !== null, 'No workspace surface')
    assert(surface.filter === 'none', `Linux clamp surface filter is ${surface.filter}`)
    assert(surface.background === solid, `Linux clamp surface is ${surface.background}`)

    return
  }

  assert(
    frame.visible <= MAX_BLUR_SURFACES,
    `Full shows ${String(frame.visible)} visible blur surfaces`,
  )
  assert(frame.visible > 0, 'Full shows no visible blur surfaces')
  assert(frame.inGrid === 0, `Full has ${String(frame.inGrid)} blurred grid elements`)

  const surface = await driver.evaluate(surfaceStyleExpression())
  assert(surface !== null, 'No workspace surface')
  assert(surface.filter.includes('blur'), `Full surface filter is ${surface.filter}`)

  await clickLabelPrefix(driver, 'Add references')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="picker-content"]')`,
    10_000,
    'the picker',
  )
  await driver.clickText('Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="picker-content"] [aria-label^="Use "]')`,
    15_000,
    'the picker tiles',
  )

  const pickerFrame = await readGlassFrame(driver)
  logFrame('full-picker', pickerFrame)
  assert(
    pickerFrame.inPicker === 0,
    `Full has ${String(pickerFrame.inPicker)} blurred picker elements`,
  )
  assert(
    pickerFrame.visible <= MAX_BLUR_SURFACES,
    `Full picker shows ${String(pickerFrame.visible)} visible blur surfaces`,
  )
}

async function offSolid(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await driver.send('Emulation.setEmulatedMedia', { features: [] })
  await openApp(context)
  await setStoredGlass(driver, 'off')
  await openImageGrid(context)

  const isLinux = await readIsLinux(driver)

  await waitGlassLevel(driver, 'off')

  if (isLinux) {
    console.log('# off checks the same solid overlay on Linux')
  }

  const frame = await readGlassFrame(driver)
  logFrame('off', frame)
  assert(frame.total === 0, `Off has ${String(frame.total)} backdrop-filter surfaces`)

  const surface = await driver.evaluate(surfaceStyleExpression())
  const solid = await driver.evaluate(solidOverlayExpression())
  assert(surface !== null, 'No workspace surface')
  assert(surface.background === solid, `Off surface background is ${surface.background}`)
}

async function reducedTransparency(context) {
  const { driver } = context
  await context.fixture('savedImage')
  await driver.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  })

  try {
    await openApp(context)

    const isLinux = await readIsLinux(driver)

    await setStoredGlass(driver, 'full')
    await driver.waitFor(
      `matchMedia('(prefers-reduced-transparency: reduce)').matches`,
      5_000,
      'the reduced transparency emulation',
    )
    await waitGlassLevel(driver, appliedGlassLevel('full', isLinux))
    await openImageGrid(context)

    const frame = await readGlassFrame(driver)
    logFrame('reduced-transparency', frame)
    assert(
      frame.total === 0,
      `Reduced transparency has ${String(frame.total)} backdrop-filter surfaces`,
    )

    const surface = await driver.evaluate(surfaceStyleExpression())
    const solid = await driver.evaluate(solidOverlayExpression())
    assert(surface !== null, 'No workspace surface')
    assert(
      surface.background === solid,
      `Reduced transparency surface background is ${surface.background}`,
    )
  } finally {
    await driver.send('Emulation.setEmulatedMedia', { features: [] })
  }
}

async function linuxClamp(context) {
  const { driver } = context
  const originalUserAgent = await driver.evaluate('navigator.userAgent')

  await driver.send('Emulation.setUserAgentOverride', {
    userAgent: LINUX_UA,
    platform: 'Linux',
    acceptLanguage: 'en-US,en',
  })

  try {
    await openApp(context)
    await setStoredGlass(driver, 'full')
    await driver.waitFor(`document.documentElement.dataset.os === 'linux'`, 10_000, 'data-os linux')
    await waitGlassLevel(driver, 'light')

    const stored = await driver.evaluate(`(() => {
      const raw = localStorage.getItem(${JSON.stringify(GLASS_STORE)})
      if (raw === null) return null
      return JSON.parse(raw).state.level ?? null
    })()`)
    assert(stored === 'light', `Linux stored glass level is ${String(stored)}`)

    await clickLabelPrefix(driver, 'Settings')
    // The settings body renders the Glass section only after its status loads.
    // Wait for that tablist, not any tablist the studio already shows.
    await driver.waitFor(
      `[...document.querySelectorAll('[role="tablist"]')].some((node) => {
        return [...node.querySelectorAll('[role="tab"]')].some((tab) => tab.innerText.trim() === 'Light')
      })`,
      10_000,
      'the glass control in settings',
    )

    const tabs = await driver.evaluate(`(() => {
      const groups = [...document.querySelectorAll('[role="tablist"]')]
      const group = groups.find((node) => {
        return [...node.querySelectorAll('[role="tab"]')].some((tab) => tab.innerText.trim() === 'Light')
      })
      if (group === undefined) return null
      return [...group.querySelectorAll('[role="tab"]')].map((tab) => {
        return { label: tab.innerText.trim(), selected: tab.getAttribute('aria-selected') === 'true' }
      })
    })()`)

    assert(tabs !== null, 'No glass control in settings')
    assert(!tabs.some((tab) => tab.label === 'Full'), 'Linux offers Full')
    assert(
      tabs.some((tab) => tab.label === 'Off'),
      'Linux does not offer Off',
    )
    assert(
      tabs.some((tab) => tab.label === 'Light' && tab.selected),
      'Linux does not select Light',
    )
  } finally {
    await driver.send('Emulation.setUserAgentOverride', { userAgent: originalUserAgent })
  }
}

function slotStyleExpression(elementExpression) {
  return `(() => {
    const node = ${elementExpression}
    if (node === null || node === undefined) return null
    const style = getComputedStyle(node)
    return {
      filter: (style.backdropFilter || style.webkitBackdropFilter || 'none').trim(),
      background: style.backgroundColor,
    }
  })()`
}

function filterStyleExpression() {
  return slotStyleExpression(`(() => {
    const node = [...document.querySelectorAll('main[data-landmark="studio-main"]:not([hidden]) button')].find((entry) => {
      return entry.getClientRects().length > 0 && entry.innerText.trim().startsWith('Filter')
    })
    return node ?? null
  })()`)
}

async function enterImageTool(driver) {
  const clicked = await driver.evaluate(`(() => {
    const node = document.querySelector('[data-image-prompt-bar] [data-model-chip]')
    if (node === null) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No image model chip')

  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, 15_000, 'the tool picker')

  const picked = await driver.evaluate(`window.__e2e.click('[data-tool-picker-row="upscale"]')`)

  assert(picked, 'No upscale tool row')

  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"] [data-tool-bar-input]')`,
    15_000,
    'the image tool input slot',
  )
}

async function enterVideoTool(driver) {
  const clicked = await driver.evaluate(`(() => {
    const node = window.__e2e.all('[data-generator-panel] [data-model-chip]').find((entry) => entry.getClientRects().length > 0)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  assert(clicked, 'No visible model chip')

  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, 15_000, 'the tool picker')

  const picked = await driver.evaluate(
    `window.__e2e.click('[data-tool-picker-row="smooth_motion"]')`,
  )

  assert(picked, 'No smooth motion tool row')

  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode] [data-tool-bar-input]')`,
    15_000,
    'the tool input slot',
  )
}

async function toolInputSlot(context) {
  const { driver, width } = context

  await context.fixture('savedVideo')
  await driver.send('Emulation.setEmulatedMedia', { features: [] })
  await openApp(context)

  const readings = []

  for (const level of ['full', 'light']) {
    await setStoredGlass(driver, level)
    await gotoTab(driver, 'Video')
    await driver.clickText('References')
    await driver.waitFor(
      `window.__e2e.exists('[data-references-box] > button')`,
      15_000,
      `the references box at ${level}`,
    )

    const references = await driver.evaluate(
      slotStyleExpression(`document.querySelector('[data-references-box] > button')`),
    )

    await enterVideoTool(driver)

    const slot = await driver.evaluate(
      slotStyleExpression(`document.querySelector('[data-video-tool-mode] [data-tool-bar-input]')`),
    )
    const filter = await driver.evaluate(filterStyleExpression())

    assert(references !== null, `No references box style at ${level}`)
    assert(slot !== null, `No tool input slot style at ${level}`)
    assert(filter !== null, `No Filter button style at ${level}`)
    assert(
      slot.filter === references.filter,
      `${level} input slot backdrop-filter ${slot.filter} != references ${references.filter}`,
    )
    assert(
      filter.filter === slot.filter,
      `${level} Filter backdrop-filter ${filter.filter} != input slot ${slot.filter}`,
    )
    assert(
      slot.background === references.background,
      `${level} input slot background ${slot.background} != references ${references.background}`,
    )

    readings.push({ level, references, slot, filter })
  }

  await setStoredGlass(driver, 'full')
  await gotoTab(driver, 'Image')
  const imageFilter = await driver.evaluate(filterStyleExpression())

  await enterImageTool(driver)

  const imageBody = await driver.evaluate(
    slotStyleExpression(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="prompt-bar-body"]')`,
    ),
  )
  const imageSlot = await driver.evaluate(
    slotStyleExpression(`document.querySelector('[data-image-prompt-bar] [data-tool-bar-input]')`),
  )

  assert(imageFilter !== null, 'No Filter button style on the Image tab')
  assert(imageBody !== null, 'No image prompt body style')
  assert(imageSlot !== null, 'No image tool input slot style')
  assert(
    imageSlot.filter === imageBody.filter,
    `image input slot backdrop-filter ${imageSlot.filter} != prompt body ${imageBody.filter}`,
  )
  assert(
    imageFilter.filter === imageSlot.filter,
    `image Filter backdrop-filter ${imageFilter.filter} != input slot ${imageSlot.filter}`,
  )

  readings.push({
    tab: 'image',
    level: 'full',
    body: imageBody,
    slot: imageSlot,
    filter: imageFilter,
  })

  console.log(`# tool-input-slot ${JSON.stringify({ width, readings })}`)
  await driver.captureScreenshot(`b9-tool-input-slot-${String(width)}`)
}

export const widths = [1440, 2560]

export const globs = ['src/ui/**', 'src/app/globals.css']

export const glassCases = [
  { name: 'glass/default-full', run: defaultFull },
  { name: 'glass/light-tint', run: lightTint },
  { name: 'glass/full-blur-budget', run: fullBlurBudget },
  { name: 'glass/off-solid', run: offSolid },
  { name: 'glass/reduced-transparency', run: reducedTransparency },
  { name: 'glass/linux-clamp', run: linuxClamp },
  { name: 'glass/tool-input-slot', run: toolInputSlot },
]
