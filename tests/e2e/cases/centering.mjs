import { gotoTab, openApp, setPrompt } from '../lib/dom.mjs'

const TOLERANCE = 0.5
const EDGE_TOLERANCE = 1

/**
 * Centers of the visible icon and text boxes of every matched control.
 * Absolute overlays and hidden children are ignored.
 */
const CENTER_JS = (selector, contentSelector) => `(() => {
  const controls = [...document.querySelectorAll(${JSON.stringify(selector)})]

  return controls.map((control) => {
    const box = ${contentSelector === null ? 'control' : `control.querySelector(${JSON.stringify(contentSelector)})`}
    if (box === null) return null

    const bounds = control.getBoundingClientRect()
    const rects = []

    for (const node of box.childNodes) {
      if (node.nodeType === 3) {
        if (!node.textContent.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect()
        if (rect.width > 0 || rect.height > 0) rects.push(rect)
        continue
      }

      if (node.nodeType !== 1) continue

      const style = getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      if (Number.parseFloat(style.opacity) <= 0.01) continue
      if (style.position === 'absolute' || style.position === 'fixed') continue

      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      rects.push(rect)
    }

    if (rects.length === 0) return null

    const left = Math.min(...rects.map((rect) => rect.left))
    const right = Math.max(...rects.map((rect) => rect.right))
    const top = Math.min(...rects.map((rect) => rect.top))
    const bottom = Math.max(...rects.map((rect) => rect.bottom))

    return {
      dx: (left + right) / 2 - (bounds.left + bounds.right) / 2,
      dy: (top + bottom) / 2 - (bounds.top + bounds.bottom) / 2,
      width: bounds.width,
      contentWidth: right - left,
      contentHeight: bottom - top,
      label: (control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 40),
    }
  })
})()`

function describe(value) {
  return `dx ${value.dx.toFixed(2)} dy ${value.dy.toFixed(2)}`
}

async function settle(driver) {
  await driver.waitFor(
    `(() => {
      if (document.fonts.status !== 'loaded') return false
      const busy = window.__e2e.all('[data-landmark="generate-action"] button[aria-busy="true"]')
      return busy.every((node) => node.getClientRects().length === 0)
    })()`,
    30_000,
    'the generate buttons to settle',
  )
}

async function checkGroups(driver, label, groups) {
  const misses = []

  for (const group of groups) {
    const rows = await driver.evaluate(CENTER_JS(group.selector, group.content ?? null))

    if (rows.every((row) => row === null)) {
      throw new Error(`${label} ${group.key}: no visible content`)
    }

    rows.forEach((row, index) => {
      if (row === null) return
      if (Math.abs(row.dx) > TOLERANCE || Math.abs(row.dy) > TOLERANCE) {
        misses.push(`${group.key}[${String(index)}] "${row.label}" ${describe(row)}`)
      }
    })

    if (group.equalWidth) {
      const widths = rows.filter((row) => row !== null).map((row) => row.width)
      const spread = Math.max(...widths) - Math.min(...widths)
      if (spread > TOLERANCE) {
        misses.push(`${group.key} widths differ by ${spread.toFixed(2)}`)
      }
    }
  }

  if (misses.length > 0) {
    throw new Error(`${label} off center: ${misses.join(', ')}`)
  }

  console.log(`# ${label} centered`)
}

/**
 * Padding, leading content and trailing chevron of each visible control in a row.
 * Used where option content sits at the left, not centered.
 */
const LEFT_EDGE_JS = (selector) => `(() => {
  const buttons = [...document.querySelectorAll(${JSON.stringify(selector)})]
  return buttons.map((button) => {
    const rect = button.getBoundingClientRect()
    const style = getComputedStyle(button)
    const padLeft = Number.parseFloat(style.paddingLeft)
    const padRight = Number.parseFloat(style.paddingRight)
    const first = button.firstElementChild
    const last = button.lastElementChild
    const isSvg = (node) => node !== null && node.tagName.toLowerCase() === 'svg'
    let leadingLeft = null
    const hasTextLeading =
      button.firstChild !== null &&
      button.firstChild.nodeType === 3 &&
      button.firstChild.textContent.trim() !== ''
    if (hasTextLeading) {
      const range = document.createRange()
      range.selectNodeContents(button.firstChild)
      leadingLeft = range.getBoundingClientRect().left
    } else if (first !== null) {
      leadingLeft = first.getBoundingClientRect().left
    }
    const hasTrailingIcon = isSvg(last) && (hasTextLeading || last !== first)
    return {
      width: rect.width,
      left: rect.left,
      right: rect.right,
      padLeft,
      padRight,
      leadingLeft,
      trailingRight: hasTrailingIcon ? last.getBoundingClientRect().right : null,
      label: (button.getAttribute('aria-label') ?? button.textContent ?? '').trim().slice(0, 40),
    }
  })
})()`

async function checkLeftEdge(driver, label, selector) {
  const rows = await driver.evaluate(LEFT_EDGE_JS(selector))

  if (rows === null || rows.length === 0) {
    throw new Error(`${label}: no visible controls`)
  }

  const widths = rows.map((row) => {
    return row.width
  })
  const spread = Math.max(...widths) - Math.min(...widths)

  if (spread > EDGE_TOLERANCE) {
    throw new Error(`${label} widths differ by ${spread.toFixed(2)}`)
  }

  for (const row of rows) {
    if (row.leadingLeft === null) {
      throw new Error(`${label} "${row.label}": no leading content`)
    }

    const expectedLeft = row.left + row.padLeft

    if (Math.abs(row.leadingLeft - expectedLeft) > EDGE_TOLERANCE) {
      throw new Error(
        `${label} "${row.label}": leading at ${row.leadingLeft.toFixed(2)}, expected ${expectedLeft.toFixed(2)}`,
      )
    }

    if (row.trailingRight !== null) {
      const expectedRight = row.right - row.padRight

      if (Math.abs(row.trailingRight - expectedRight) > EDGE_TOLERANCE) {
        throw new Error(
          `${label} "${row.label}": chevron at ${row.trailingRight.toFixed(2)}, expected ${expectedRight.toFixed(2)}`,
        )
      }
    }
  }

  console.log(`# ${label} left aligned`)
}

const ISLAND_VIEW = '[data-history-controls]'

function videoGroups() {
  return [
    {
      key: 'workspace tabs',
      selector:
        '[data-landmark="workspace-switch"] [role="tab"]:not([data-demo-workspace="timeline"])',
      equalWidth: true,
    },
    {
      key: 'timeline tab',
      selector: '[data-landmark="workspace-switch"] [data-demo-workspace="timeline"]',
    },
    { key: 'view switch', selector: '[aria-label="View"] [role="tab"]' },
    { key: 'jobs button', selector: '[data-jobs-trigger]' },
    { key: 'filter', selector: '[data-landmark="filter-trigger"]' },
    { key: 'toolbar buttons', selector: `${ISLAND_VIEW} button` },
    { key: 'generate', selector: '[data-landmark="generate-action"] button' },
    {
      key: 'frame tiles',
      selector: '[data-keep-panels]',
      content: '[data-center-content]',
    },
  ]
}

function imageGroups() {
  return [
    {
      key: 'workspace tabs',
      selector: '[data-landmark="island-tabs"] [role="tab"]:not([data-demo-workspace="timeline"])',
      equalWidth: true,
    },
    {
      key: 'timeline tab',
      selector: '[data-landmark="island-tabs"] [data-demo-workspace="timeline"]',
    },
    { key: 'view switch', selector: '[aria-label="View"] [role="tab"]' },
    { key: 'image chips', selector: '[data-image-controls] button' },
    { key: 'generate', selector: '[data-landmark="generate-action"] button' },
  ]
}

async function video(context) {
  const { driver } = context

  await context.fixture('savedVideo')
  await openApp(context)
  await gotoTab(driver, 'Video')
  await settle(driver)
  await checkGroups(driver, 'video', videoGroups())
  await checkLeftEdge(driver, 'video chips', '[data-settings-row] button')
  await driver.evaluate(`(() => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((node) => {
      return node.textContent.trim() === 'References'
    })
    tab?.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-landmark="references-empty"]')`,
    15_000,
    'the references empty state',
  )
  await checkGroups(driver, 'video references', [
    { key: 'reference tile', selector: '[data-landmark="references-empty"]' },
  ])
}

async function image(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await settle(driver)
  await checkGroups(driver, 'image disabled', imageGroups())
  await setPrompt(driver, 'A quiet cabin above the fog at dawn')
  await settle(driver)
  await checkGroups(driver, 'image enabled', imageGroups())
}

export const widths = [1440]

export const globs = [
  'src/ui/**',
  'src/features/history/**',
  'src/features/generator/**',
  'src/features/image-generator/**',
  'src/features/workspace/**',
]

export const centeringCases = [
  { name: 'centering/video', run: video },
  { name: 'centering/image', run: image },
]
