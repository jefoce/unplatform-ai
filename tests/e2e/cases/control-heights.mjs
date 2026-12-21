import sharp from 'sharp'

import {
  confirmDialog,
  gotoTab,
  openApp,
  openImagePicker,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
} from '../lib/dom.mjs'
import { innerRadius } from '../lib/radius.mjs'
import { seedImage, seedVideo } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const TOLERANCE = 0.5
const SHELL_PADDING = 4
const CONTROL_RADIUS = 12
const CONTROL_SELECTOR =
  'button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], input[type="range"]'

function readSurface(elementExpression, controlSelector = CONTROL_SELECTOR) {
  return `(() => {
    const surface = ${elementExpression}
    if (surface === null || surface === undefined) return null
    const isVisible = (node) => {
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && rect.height > 0 && node.offsetParent !== null
    }
    const labelOf = (node) => {
      const label = node.getAttribute('aria-label') ?? node.innerText ?? node.tagName
      return label.trim().replace(/\\s+/g, ' ').slice(0, 32)
    }
    const heightOf = (node) => Math.round(node.getBoundingClientRect().height * 100) / 100
    const controls = [...surface.querySelectorAll(${JSON.stringify(controlSelector)})]
      .filter(isVisible)
      .map((node) => ({ label: labelOf(node), height: heightOf(node) }))
    const groups = [...surface.querySelectorAll('[role="tablist"], .glass-control, .glass')]
      .filter((node) => node !== surface && isVisible(node))
      .map((node) => ({
        label: labelOf(node),
        height: heightOf(node),
        childCount: node.querySelectorAll(${JSON.stringify(controlSelector)}).length,
      }))
      .filter((group) => group.childCount >= 2)
    return { controls, groups }
  })()`
}

function assertSurface(name, reading) {
  if (reading === null) {
    throw new Error(`Surface missing: ${name}`)
  }

  const heights = reading.controls.map((control) => {
    return control.height
  })

  if (heights.length === 0) {
    throw new Error(`Surface has no controls: ${name}`)
  }

  const spread = Math.max(...heights) - Math.min(...heights)

  if (spread > TOLERANCE) {
    const list = reading.controls
      .map((control) => {
        return `${control.label}=${String(control.height)}`
      })
      .join(', ')

    throw new Error(`${name} control heights differ by ${String(spread)}px: ${list}`)
  }

  const controlHeight = heights[0]

  for (const group of reading.groups) {
    const expected = controlHeight + SHELL_PADDING

    if (Math.abs(group.height - expected) > TOLERANCE) {
      throw new Error(
        `${name} group "${group.label}" is ${String(group.height)}px, expected ${String(expected)}px`,
      )
    }
  }

  return { name, controlHeight, controls: reading.controls, groups: reading.groups }
}

function report(name, reading) {
  console.log(`# ${name} ${JSON.stringify(assertSurface(name, reading))}`)
}

async function promptBar(context) {
  const { driver } = context

  await openApp(context)
  await driver.waitFor(`window.__e2e.exists('[data-prompt-footer]')`, 15_000, 'the prompt footer')

  report(
    'prompt-bar',
    await driver.evaluate(readSurface(`document.querySelector('[data-prompt-footer]')`)),
  )
}

const READ_HISTORY_CONTROLS = `(() => {
  const clusters = [...document.querySelectorAll('[data-history-controls]')]
  const cluster = clusters.find((node) => node.getBoundingClientRect().width > 0)
  if (cluster === undefined) return null
  const toolbar = cluster.closest('div.h-14') ?? cluster.parentElement
  const history = toolbar === null ? null : toolbar.querySelector(':scope > span')
  const zoom = [...cluster.children].find((node) => {
    return node.querySelector('[aria-label="Zoom"]') !== null
  })
  const view = cluster.querySelector('[role="tablist"]')
  const jobs = cluster.querySelector('[data-jobs-trigger]')
  const filter = [...cluster.querySelectorAll('button')].find((node) => {
    return node.innerText.trim().startsWith('Filter')
  })
  const probe = document.createElement('div')
  probe.style.position = 'fixed'
  probe.style.visibility = 'hidden'
  probe.style.borderTopLeftRadius = 'var(--radius-control)'
  document.documentElement.appendChild(probe)
  const tokenRadius = getComputedStyle(probe).borderTopLeftRadius
  probe.remove()
  const tokenHeight = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue('--control-md'),
  )
  const read = (node) => {
    const rect = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    return {
      height: Math.round(rect.height * 100) / 100,
      top: Math.round(rect.top * 100) / 100,
      left: Math.round(rect.left * 100) / 100,
      right: Math.round(rect.right * 100) / 100,
      radius: style.borderTopLeftRadius,
      background: style.backgroundColor,
    }
  }
  const items = []
  for (const [key, node] of Object.entries({ history, zoom, view, jobs, filter })) {
    if (node !== null && node !== undefined) items.push({ key, ...read(node) })
  }
  return { tokenHeight, tokenRadius, items }
})()`

function assertHistoryControls(name, reading, expectedKeys) {
  if (reading === null) {
    throw new Error(`History controls missing: ${name}`)
  }

  const found = new Map(
    reading.items.map((item) => {
      return [item.key, item]
    }),
  )

  for (const key of expectedKeys) {
    if (!found.has(key)) {
      throw new Error(`${name} misses the ${key} control`)
    }
  }

  const items = expectedKeys.map((key) => found.get(key))
  const heights = items.map((item) => item.height)
  const tops = items.map((item) => item.top)
  const radii = items.map((item) => item.radius)
  const heightSpread = Math.max(...heights) - Math.min(...heights)
  const topSpread = Math.max(...tops) - Math.min(...tops)

  if (heightSpread > TOLERANCE) {
    throw new Error(`${name} heights differ by ${String(heightSpread)}px: ${JSON.stringify(items)}`)
  }

  if (topSpread > TOLERANCE) {
    throw new Error(`${name} tops differ by ${String(topSpread)}px: ${JSON.stringify(items)}`)
  }

  for (const item of items) {
    if (Math.abs(item.height - reading.tokenHeight) > TOLERANCE) {
      throw new Error(
        `${name} ${item.key} is ${String(item.height)}px, token is ${String(reading.tokenHeight)}px`,
      )
    }
  }

  if (new Set(radii).size !== 1) {
    throw new Error(`${name} radii differ: ${JSON.stringify(items)}`)
  }

  if (radii[0] !== reading.tokenRadius) {
    throw new Error(`${name} radius is ${radii[0]}, token is ${reading.tokenRadius}`)
  }

  const history = found.get('history')

  if (history !== undefined && history.background !== 'rgba(0, 0, 0, 0)') {
    throw new Error(`${name} history pill has a fill: ${history.background}`)
  }

  const jobs = found.get('jobs')
  const filter = found.get('filter')

  if (jobs !== undefined && filter !== undefined && jobs.left < filter.right - TOLERANCE) {
    throw new Error(
      `${name} jobs counter at ${String(jobs.left)}px overlaps Filter ending at ${String(filter.right)}px`,
    )
  }

  return { name, tokenHeight: reading.tokenHeight, heights, tops, items }
}

function assertAlignedTops(name, videoItems, imageItems) {
  const imageTops = new Map(
    imageItems.map((item) => {
      return [item.key, item.top]
    }),
  )

  for (const item of videoItems) {
    if (!imageTops.has(item.key)) {
      continue
    }

    const imageTop = imageTops.get(item.key)

    if (Math.abs(item.top - imageTop) > TOLERANCE) {
      throw new Error(
        `${name} ${item.key} top differs: video ${String(item.top)}, image ${String(imageTop)}`,
      )
    }
  }
}

async function historyToolbar(context) {
  const { driver, width } = context

  await openApp(context)

  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('div.h-14 [role="tablist"]')`,
    15_000,
    'the history toolbar',
  )
  const video = await driver.evaluate(READ_HISTORY_CONTROLS)
  const videoResult = assertHistoryControls('history-toolbar-video', video, [
    'history',
    'zoom',
    'view',
    'jobs',
    'filter',
  ])
  console.log(`# history-toolbar-video ${JSON.stringify(videoResult)}`)
  await driver.captureScreenshot(`b5-toolbar-video-${String(width)}`)

  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('main[data-landmark="studio-main"]:not([hidden]) [data-history-controls]')`,
    15_000,
    'the image toolbar',
  )
  const image = await driver.evaluate(READ_HISTORY_CONTROLS)
  const imageResult = assertHistoryControls('history-toolbar-image', image, [
    'zoom',
    'view',
    'jobs',
    'filter',
  ])
  console.log(`# history-toolbar-image ${JSON.stringify(imageResult)}`)
  assertAlignedTops('history-toolbar', videoResult.items, imageResult.items)
  await driver.captureScreenshot(`b5-toolbar-image-${String(width)}`)
}

const HEADER_ACTIONS = `(() => {
  const groups = [...document.querySelectorAll('[data-header-actions]')]
  return groups.find((node) => node.getBoundingClientRect().width > 0) ?? null
})()`

async function headerActions(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(`window.__e2e.exists('[data-header-actions]')`, 15_000, 'the header actions')
  report('header-actions', await driver.evaluate(readSurface(HEADER_ACTIONS)))
  await driver.captureScreenshot(`b7-header-video-${String(width)}`)

  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-island] [data-header-actions]')`,
    15_000,
    'the island header actions',
  )
  report('header-actions-image', await driver.evaluate(readSurface(HEADER_ACTIONS)))
  await driver.captureScreenshot(`b7-header-image-${String(width)}`)
}

const SETTINGS_ROW = `document.querySelector('[data-settings-row]')`

async function settingsRow(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(`window.__e2e.exists('[data-settings-row]')`, 15_000, 'the options row')

  report('settings-row', await driver.evaluate(readSurface(SETTINGS_ROW)))
}

const FILTER_BUTTON = `(() => {
  const toolbars = [...document.querySelectorAll('div.h-14')]
  const toolbar = toolbars.find((node) => node.querySelector('[role="tablist"]') !== null)
  if (toolbar === undefined) return null
  return [...toolbar.querySelectorAll('button')].find((node) => node.innerText.trim().startsWith('Filter')) ?? null
})()`

async function toastAnchor(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('div.h-14 [role="tablist"]')`,
    15_000,
    'the history toolbar',
  )

  await setPrompt(driver, 'toast anchor')
  await driver.click('[data-clear-draft]')
  await confirmDialog(driver, 'Clear prompt and inputs?', 'Clear')
  await driver.waitFor(
    `window.__e2e.exists('[data-sonner-toaster] [data-sonner-toast]')`,
    15_000,
    'the toast',
  )

  await new Promise((resolve) => {
    setTimeout(resolve, 500)
  })

  const reading = await driver.evaluate(`(() => {
    const filter = ${FILTER_BUTTON}
    const toast = document.querySelector('[data-sonner-toaster] [data-sonner-toast]')
    if (filter === null || toast === null) return null
    const cluster = filter.closest('div.h-14')?.querySelector('[data-history-controls]')
    const anchor = (cluster ?? filter).getBoundingClientRect()
    const toastRect = toast.getBoundingClientRect()
    const rootValue = getComputedStyle(document.documentElement).getPropertyValue('--toast-right').trim()
    return {
      toolbarRight: anchor.right,
      toastRight: toastRect.right,
      rootValue,
      innerWidth: window.innerWidth,
    }
  })()`)

  if (reading === null) {
    throw new Error('The filter button or the toast is missing')
  }

  const expected = reading.innerWidth - reading.toolbarRight
  const delta = Math.abs(reading.toastRight - reading.toolbarRight)

  console.log(`# toast-anchor ${JSON.stringify({ ...reading, expected, delta })}`)
  await driver.captureScreenshot(`b6-toast-${String(width)}`)

  if (Math.abs(expected - Number.parseFloat(reading.rootValue)) > 1) {
    throw new Error(`--toast-right is ${reading.rootValue}, expected ${String(expected)}px`)
  }

  if (delta > 1) {
    throw new Error(
      `The toast right edge is ${String(reading.toastRight)}px, the toolbar right edge is ${String(reading.toolbarRight)}px`,
    )
  }
}

const PICKER_HEADER = `document.querySelector('[aria-label="Close picker"]')?.parentElement`

async function pickerHeader(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await openImagePicker(driver)

  report('picker-header', await driver.evaluate(readSurface(PICKER_HEADER)))
}

async function clickMenuItem(driver, label) {
  const clicked = await driver.evaluate(`(() => {
    const items = window.__e2e.all('[role="menuitem"]').filter((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    const item = items.find((node) => {
      const rect = node.getBoundingClientRect()
      const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return top !== null && top.closest('[role="menuitem"]') === node
    })
    if (item === undefined) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No ${label} menu item`)
  }
}

async function seedAndOpenImage(context, prompt) {
  const { driver, server } = context

  await seedImage(server, prompt)
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists('[id^="history-item-"]')`, 20_000, 'the image tile')
}

async function openImageTools(context, label) {
  const { driver } = context

  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the image viewer')
  await driver.clickLabel('Tools')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    15_000,
    `the ${label} menu item`,
  )
  await clickMenuItem(driver, label)
}

const TOOLS_PILL_SURFACE = `(() => {
  const dialogs = [...document.querySelectorAll('[role="dialog"]')]
  const scope = dialogs.find((node) => node.querySelector('[data-tool-open]') !== null) ?? document
  return scope.querySelector('[data-tool-open]')?.parentElement ?? null
})()`

async function toolsPill(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e control heights pill ${String(Date.now())}`, {
    resolution: '480p',
  })

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.historyView])
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${record.id}')`,
    20_000,
    'the video tile',
  )
  await driver.click(`#history-item-${record.id} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, 15_000, 'the details dialog')

  report('tools-pill', await driver.evaluate(readSurface(TOOLS_PILL_SURFACE)))
}

async function toolPanel(context) {
  const { driver } = context

  await seedAndOpenImage(context, `e2e control heights upscale ${String(Date.now())}`)
  await openImageTools(context, 'Upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-panel-footer]')`,
    15_000,
    'the tool panel footer',
  )

  report(
    'tool-panel',
    await driver.evaluate(readSurface(`document.querySelector('[data-tool-panel-footer]')`)),
  )
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    15_000,
    `a visible ${selector}`,
  )
}

function readBox(elementExpression) {
  return `(() => {
    const node = ${elementExpression}
    if (node === null || node === undefined) return null
    const rect = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    return {
      x: Math.round(rect.x * 100) / 100,
      y: Math.round(rect.y * 100) / 100,
      width: Math.round(rect.width * 100) / 100,
      height: Math.round(rect.height * 100) / 100,
      radius: style.borderRadius,
      paddingBottom: style.paddingBottom,
      classes: (node.getAttribute('class') ?? '').split(/\\s+/).filter(Boolean).sort().join(' '),
    }
  })()`
}

function assertHeightEqual(name, expected, actual) {
  if (expected === null || actual === null) {
    throw new Error(`Missing ${name} rect`)
  }

  if (Math.abs(expected.height - actual.height) > 1) {
    throw new Error(
      `${name} height differs: ${String(expected.height)} vs ${String(actual.height)}`,
    )
  }
}

function assertTriggerEqual(name, model, setting) {
  if (model === null || setting === null) {
    throw new Error(`Missing ${name} trigger`)
  }

  if (Math.abs(model.height - setting.height) > TOLERANCE) {
    throw new Error(`${name} height differs: ${String(model.height)} vs ${String(setting.height)}`)
  }

  if (Math.abs(model.y - setting.y) > TOLERANCE) {
    throw new Error(`${name} top differs: ${String(model.y)} vs ${String(setting.y)}`)
  }

  if (model.radius !== setting.radius) {
    throw new Error(`${name} radius differs: ${model.radius} vs ${setting.radius}`)
  }

  if (model.classes !== setting.classes) {
    throw new Error(`${name} classes differ: ${model.classes} vs ${setting.classes}`)
  }
}

async function enterToolMode(driver, panel, tool) {
  await clickVisible(driver, `${panel} [data-model-chip]`)
  await driver.waitFor(`window.__e2e.exists('[data-tool-picker-row]')`, 15_000, 'the tool picker')
  await clickVisible(driver, `[data-tool-picker-row="${tool}"]`)
}

async function imageToolBar(context) {
  const { driver, width } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar]')`,
    15_000,
    'the image prompt bar',
  )

  const normalGenerate = await driver.evaluate(
    readBox(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')`,
    ),
  )
  const normalBody = await driver.evaluate(
    readBox(`document.querySelector('[data-image-prompt-bar] [data-landmark="prompt-bar-body"]')`),
  )

  await enterToolMode(driver, '[data-image-prompt-bar]', 'upscale')
  await driver.waitFor(
    `window.__e2e.exists('[data-image-prompt-bar][data-tool-mode="upscale"]')`,
    15_000,
    'the image tool bar',
  )

  const toolGenerate = await driver.evaluate(
    readBox(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="generate-action"] button')`,
    ),
  )
  const toolBody = await driver.evaluate(
    readBox(`document.querySelector('[data-image-prompt-bar] [data-landmark="prompt-bar-body"]')`),
  )
  const model = await driver.evaluate(
    readBox(`document.querySelector('[data-image-prompt-bar] [data-model-chip]')`),
  )
  const setting = await driver.evaluate(
    readBox(`document.querySelector('[data-image-prompt-bar] button[aria-label^="Target:"]')`),
  )

  assertHeightEqual('image Generate', normalGenerate, toolGenerate)

  if (normalBody === null || toolBody === null) {
    throw new Error('Missing image prompt body')
  }

  if (normalBody.paddingBottom !== toolBody.paddingBottom) {
    throw new Error(
      `Image prompt bottom padding differs: ${normalBody.paddingBottom} vs ${toolBody.paddingBottom}`,
    )
  }

  const toolSurface = await driver.evaluate(
    readBox(
      `document.querySelector('[data-image-prompt-bar] [data-landmark="prompt-bar-surface"]')`,
    ),
  )

  if (toolSurface === null) {
    throw new Error('Missing image prompt surface')
  }

  const expectedBodyRadius = innerRadius(
    Number.parseFloat(toolSurface.radius),
    SHELL_PADDING,
    CONTROL_RADIUS,
  )

  if (Number.parseFloat(toolBody.radius) !== expectedBodyRadius) {
    throw new Error(
      `Image tool body radius is ${toolBody.radius}, expected ${String(expectedBodyRadius)}px`,
    )
  }

  assertTriggerEqual('image tool trigger', model, setting)

  console.log(
    `# image-tool-bar ${JSON.stringify({ width, normalGenerate, toolGenerate, model, setting })}`,
  )
  await driver.captureScreenshot(`b8-image-tool-bar-${String(width)}`)
}

async function videoToolBar(context) {
  const { driver, width } = context

  await context.fixture('savedVideo')
  await openApp(context)
  await gotoTab(driver, 'Video')
  await driver.waitFor(
    `window.__e2e.exists('[data-generator-panel]')`,
    15_000,
    'the generator panel',
  )

  const normalGenerate = await driver.evaluate(
    readBox(
      `document.querySelector('main[data-landmark="studio-main"]:not([hidden]) aside [data-landmark="generate-action"] button')`,
    ),
  )
  const normalFooter = await driver.evaluate(
    readBox(
      `document.querySelector('main[data-landmark="studio-main"]:not([hidden]) aside [data-landmark="generate-action"]').closest('[data-generate-footer]')`,
    ),
  )

  await driver.captureScreenshot(`b8-video-panel-normal-${String(width)}`)

  await enterToolMode(driver, '[data-generator-panel]', 'smooth_motion')
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    15_000,
    'the video tool mode',
  )

  const toolGenerate = await driver.evaluate(
    readBox(
      `document.querySelector('[data-video-tool-mode] [data-landmark="generate-action"] button')`,
    ),
  )
  const toolFooter = await driver.evaluate(
    readBox(
      `document.querySelector('[data-video-tool-mode] [data-landmark="generate-action"]').closest('[data-generate-footer]')`,
    ),
  )

  assertHeightEqual('video Generate', normalGenerate, toolGenerate)

  if (normalFooter === null || toolFooter === null) {
    throw new Error('Missing video generate footer')
  }

  if (normalFooter.paddingBottom !== toolFooter.paddingBottom) {
    throw new Error(
      `Video generate bottom padding differs: ${normalFooter.paddingBottom} vs ${toolFooter.paddingBottom}`,
    )
  }

  const bounds = await driver.evaluate(`(() => {
    const main = document.querySelector('main[data-landmark="studio-main"]:not([hidden])')
    const aside = main?.querySelector('aside')
    const section = main?.querySelector('section')
    const footer = main?.querySelector('[data-video-tool-mode] [data-generate-footer]')
    if (!aside || !section || !footer) return null
    const a = aside.getBoundingClientRect()
    const s = section.getBoundingClientRect()
    const f = footer.getBoundingClientRect()
    return { asideBottom: a.bottom, asideHeight: a.height, sectionHeight: s.height, footerBottom: f.bottom }
  })()`)

  if (bounds === null) {
    throw new Error('Missing video panel bounds')
  }

  if (bounds.asideHeight > bounds.sectionHeight + 1) {
    throw new Error(
      `The video panel is ${String(bounds.asideHeight)} px high, over the history ${String(bounds.sectionHeight)} px`,
    )
  }

  if (bounds.footerBottom > bounds.asideBottom + 1) {
    throw new Error(
      `The video generate footer clips at ${String(bounds.footerBottom)} over ${String(bounds.asideBottom)}`,
    )
  }

  console.log(`# video-tool-bar ${JSON.stringify({ width, normalGenerate, toolGenerate })}`)
  await driver.captureScreenshot(`b8-video-tool-bar-${String(width)}`)
}

async function maskSurfaces(context) {
  const { driver } = context

  await seedAndOpenImage(context, `e2e control heights mask ${String(Date.now())}`)
  await openImageTools(context, 'Mask')
  await driver.waitFor(`window.__e2e.exists('[data-mask-editor]')`, 20_000, 'the mask editor')

  report(
    'mask-toolbar',
    await driver.evaluate(readSurface(`document.querySelector('[data-mask-bar]')`, 'button')),
  )
  report(
    'mask-footer',
    await driver.evaluate(readSurface(`document.querySelector('[data-mask-actions]')`, 'button')),
  )
}

async function cleanUpSurfaces(context) {
  const { driver } = context

  await seedAndOpenImage(context, `e2e control heights clean up ${String(Date.now())}`)
  await openImageTools(context, 'Clean up')
  await driver.waitFor(
    `window.__e2e.exists('[data-clean-up-editor]')`,
    20_000,
    'the clean up editor',
  )

  report(
    'clean-up-toolbar',
    await driver.evaluate(
      readSurface(`document.querySelector('[data-clean-up-editor] [data-mask-bar]')`, 'button'),
    ),
  )
  report(
    'clean-up-footer',
    await driver.evaluate(
      readSurface(`document.querySelector('[data-clean-up-editor] [data-mask-actions]')`, 'button'),
    ),
  )
}

async function forceHover(driver, selector) {
  await driver.send('DOM.enable')
  await driver.send('CSS.enable')
  const { root } = await driver.send('DOM.getDocument', { depth: -1 })
  const { nodeId } = await driver.send('DOM.querySelector', { nodeId: root.nodeId, selector })

  if (nodeId === 0) {
    throw new Error(`No node for ${selector}`)
  }

  await driver.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })
}

async function readRect(driver, selector) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  })()`)
}

async function captureClip(driver, rect) {
  const { data } = await driver.send('Page.captureScreenshot', {
    format: 'png',
    clip: {
      x: Math.max(0, rect.x - 2),
      y: Math.max(0, rect.y - 2),
      width: rect.width + 4,
      height: rect.height + 4,
      scale: 1,
    },
  })

  return data
}

function differingPixels(rest, hover) {
  const count = Math.floor(Math.min(rest.length, hover.length) / 4)
  let differing = 0

  for (let index = 0; index < count; index += 1) {
    const offset = index * 4
    const isDifferent =
      rest[offset] !== hover[offset] ||
      rest[offset + 1] !== hover[offset + 1] ||
      rest[offset + 2] !== hover[offset + 2] ||
      rest[offset + 3] !== hover[offset + 3]

    if (isDifferent) {
      differing += 1
    }
  }

  return { count, differing }
}

/**
 * Forces `:hover` on the card and button with CDP, then compares the icon rect
 * and the button pixels before and after. Shared by the card icon check.
 */
export async function measureHoverIcon(params) {
  const { driver, cardSelector, buttonSelector, iconSelector } = params

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(buttonSelector)})`,
    15_000,
    'the card action',
  )

  const buttonRect = await readRect(driver, buttonSelector)
  const restRect = await readRect(driver, iconSelector)

  if (buttonRect === null || restRect === null) {
    throw new Error('The card action has no rect')
  }

  const restShot = await captureClip(driver, buttonRect)

  await forceHover(driver, cardSelector)
  await forceHover(driver, buttonSelector)
  await new Promise((resolve) => {
    setTimeout(resolve, 350)
  })

  const hoverRect = await readRect(driver, iconSelector)
  const hoverShot = await captureClip(driver, buttonRect)

  if (hoverRect === null) {
    throw new Error('The card action icon disappeared on hover')
  }

  const restPixels = await sharp(Buffer.from(restShot, 'base64')).ensureAlpha().raw().toBuffer()
  const hoverPixels = await sharp(Buffer.from(hoverShot, 'base64')).ensureAlpha().raw().toBuffer()
  const pixels = differingPixels(restPixels, hoverPixels)

  return {
    restRect,
    hoverRect,
    dx: Math.round((hoverRect.x - restRect.x) * 100) / 100,
    dy: Math.round((hoverRect.y - restRect.y) * 100) / 100,
    pixels,
  }
}

const HOVER_CARD = '[id^="history-item-"] .group\\/card'
const HOVER_BUTTON = '[id^="history-item-"] [aria-label="More actions"]'
const HOVER_ICON = '[id^="history-item-"] [aria-label="More actions"] svg'

async function hoverIcons(context) {
  const { driver, server } = context

  await seedVideo(server, `e2e hover icons ${String(Date.now())}`)
  await openApp(context)
  await gotoTab(driver, 'Video')
  await setView(driver, 'Grid')
  await driver.waitFor(`window.__e2e.exists('[id^="history-item-"]')`, 20_000, 'the history tile')

  const result = await measureHoverIcon({
    driver,
    cardSelector: HOVER_CARD,
    buttonSelector: HOVER_BUTTON,
    iconSelector: HOVER_ICON,
  })

  console.log(`# hover-icons ${JSON.stringify(result)}`)

  if (result.pixels.count === 0) {
    throw new Error('The hover capture is empty')
  }
}

async function selectImageModel(driver, id) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]') !== null`,
    30_000,
    `${id} model row`,
  )
  await driver.evaluate(
    `document.querySelector('[data-model-menu] [data-demo-model=${JSON.stringify(id)}]').click()`,
  )
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    30_000,
    'the model picker to close',
  )
}

async function countStepper(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectImageModel(driver, 'muse-image-2')
  await driver.waitFor(
    `window.__e2e.exists('[data-demo-image-count]')`,
    20_000,
    'the image count stepper',
  )

  const reading = await driver.evaluate(`(() => {
    const chip = document.querySelector('[data-demo-image-count]')
    if (chip === null) return null
    const buttons = [...chip.querySelectorAll('button')]
    if (buttons.length < 2) return null
    const box = chip.getBoundingClientRect()
    const first = buttons[0].getBoundingClientRect()
    const last = buttons[buttons.length - 1].getBoundingClientRect()
    return {
      box: { top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height },
      first: { top: first.top, bottom: first.bottom, left: first.left, height: first.height, width: first.width },
      last: { top: last.top, bottom: last.bottom, right: last.right, height: last.height, width: last.width },
    }
  })()`)

  if (reading === null) {
    throw new Error('The count stepper is missing')
  }

  const round = (value) => {
    return Math.round(value * 100) / 100
  }
  const gapTop = round(reading.first.top - reading.box.top)
  const gapBottom = round(reading.box.bottom - reading.first.bottom)
  const gapLeft = round(reading.first.left - reading.box.left)
  const gapRight = round(reading.box.right - reading.last.right)
  const result = { gapTop, gapBottom, gapLeft, gapRight, first: reading.first, last: reading.last }

  console.log(`# count-stepper ${JSON.stringify(result)}`)

  if (gapTop !== 2 || gapBottom !== 2 || gapLeft !== 2 || gapRight !== 2) {
    throw new Error(`The stepper fill is not inset by 2 px: ${JSON.stringify(result)}`)
  }

  if (reading.first.width !== reading.first.height || reading.last.width !== reading.last.height) {
    throw new Error('The stepper buttons are not square')
  }

  if (reading.box.height - reading.first.height !== 4) {
    throw new Error('The stepper buttons do not fill the inner height')
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/ui/**',
  'src/app/layout.tsx',
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/history/**',
  'src/features/media-picker/**',
  'src/features/settings/**',
  'src/features/tools/**',
  'src/features/workspace/**',
]

export const controlHeightCases = [
  {
    name: 'control-heights/prompt-bar',
    run: promptBar,
  },
  {
    name: 'control-heights/history-toolbar',
    run: historyToolbar,
  },
  {
    name: 'control-heights/settings-row',
    run: settingsRow,
  },
  {
    name: 'control-heights/header-actions',
    run: headerActions,
  },
  {
    name: 'control-heights/toast-anchor',
    run: toastAnchor,
  },
  {
    name: 'control-heights/picker-header',
    run: pickerHeader,
  },
  {
    name: 'control-heights/hover-icons',
    run: hoverIcons,
  },
  {
    name: 'control-heights/tools-pill',
    run: toolsPill,
  },
  {
    name: 'control-heights/tool-panel',
    run: toolPanel,
  },
  {
    name: 'control-heights/image-tool-bar',
    run: imageToolBar,
  },
  {
    name: 'control-heights/video-tool-bar',
    run: videoToolBar,
  },
  {
    name: 'control-heights/mask',
    run: maskSurfaces,
  },
  {
    name: 'control-heights/count-stepper',
    run: countStepper,
  },
  {
    name: 'control-heights/clean-up',
    run: cleanUpSurfaces,
    needsSeed: false,
    fresh: true,
  },
]
