import {
  clickLabelPrefix,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  tileClick,
  waitPicker,
} from '../lib/dom.mjs'
import { clickFirstGeneration, selectLocalImageModel } from '../lib/mask.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'

const MEDIA_SELECTOR =
  'img, video, canvas, picture, audio, [data-media-stage], [data-mask-canvas], [data-audit-allow]'

/**
 * Every background, border and shadow color under the body, with the token
 * palette read from the document root and the media surfaces removed.
 */
const COLLECT_JS = `(() => {
  function hexToRgba(hex) {
    const value = hex.slice(1)
    if (value.length === 3 || value.length === 4) {
      const parts = [...value].map((part) => Number.parseInt(part + part, 16))
      return [parts[0], parts[1], parts[2], parts[3] === undefined ? 1 : parts[3] / 255]
    }
    const parts = value.match(/.{2}/g) ?? []
    const numbers = parts.map((part) => Number.parseInt(part, 16))
    return [numbers[0], numbers[1], numbers[2], numbers[3] === undefined ? 1 : numbers[3] / 255]
  }

  function rgbToRgba(text) {
    const numbers = (text.match(/[\\d.]+/g) ?? []).map(Number)
    return [numbers[0], numbers[1], numbers[2], numbers[3] === undefined ? 1 : numbers[3]]
  }

  function colorsIn(text) {
    if (!text || text === 'none') return []
    const found = []
    for (const match of text.match(/#[0-9a-fA-F]{3,8}/g) ?? []) {
      found.push(hexToRgba(match))
    }
    for (const match of text.match(/rgba?\\([^)]*\\)/g) ?? []) {
      found.push(rgbToRgba(match))
    }
    return found
  }

  function describe(node) {
    const rect = node.getBoundingClientRect()
    const label = node.getAttribute('aria-label') ?? node.getAttribute('data-landmark') ?? ''
    const name = node.tagName.toLowerCase() + (node.id ? '#' + node.id : '')
    const className = typeof node.className === 'string' ? node.className.slice(0, 120) : ''
    return { name, label, className, rect: [rect.x, rect.y, rect.width, rect.height].map(Math.round) }
  }

  const rootStyle = getComputedStyle(document.documentElement)
  const allowed = new Set(['0,0,0', '255,255,255'])
  const accent = []

  for (let index = 0; index < rootStyle.length; index += 1) {
    const name = rootStyle[index]
    if (!name.startsWith('--')) continue
    for (const color of colorsIn(rootStyle.getPropertyValue(name))) {
      allowed.add(color.slice(0, 3).join(','))
      if (
        name === '--color-accent' ||
        name === '--color-accent-hi' ||
        name === '--color-on-accent'
      ) {
        accent.push(color.slice(0, 3))
      }
    }
  }

  function isAccent(rgb) {
    return accent.some((base) => base.every((channel, index) => Math.abs(channel - rgb[index]) <= 8))
  }

  const flags = []
  const seen = new Set()
  const scaleNames = ['--color-page', '--color-page-2', '--color-surface', '--color-surface-2']
  const scale = scaleNames.map((name) => {
    const first = colorsIn(rootStyle.getPropertyValue(name))[0]
    return first === undefined ? null : first.slice(0, 3)
  })
  const isScaleTint = (rgb) => {
    const [red, green, blue] = rgb
    return red < green && green < blue && green - red <= 6 && blue - green <= 6
  }
  const scaleLevels = scale.map((rgb) => {
    return rgb === null ? null : (rgb[0] + rgb[1] + rgb[2]) / 3
  })
  const isScaleOrdered = scaleLevels.every((level, index) => {
    if (level === null) return false
    if (index === 0) return true
    return scaleLevels[index - 1] !== null && level > scaleLevels[index - 1]
  })

  if (!scale.every((rgb) => rgb !== null && isScaleTint(rgb)) || !isScaleOrdered) {
    flags.push({
      kind: 'scale',
      property: 'palette',
      color: JSON.stringify(scale),
      element: { name: 'root', label: '', className: '', rect: [] },
    })
  }

  for (const node of document.querySelectorAll('body *')) {
    if (node.closest(${JSON.stringify(MEDIA_SELECTOR)}) !== null) continue

    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) continue

    const style = getComputedStyle(node)
    if (style.display === 'none' || style.visibility !== 'visible') continue
    if (Number.parseFloat(style.opacity) <= 0.01) continue

    const properties = [['background-color', style.backgroundColor]]

    const borders = [
      ['border-top-color', style.borderTopColor, style.borderTopWidth],
      ['border-right-color', style.borderRightColor, style.borderRightWidth],
      ['border-bottom-color', style.borderBottomColor, style.borderBottomWidth],
      ['border-left-color', style.borderLeftColor, style.borderLeftWidth],
    ]

    for (const [property, color, width] of borders) {
      if (Number.parseFloat(width) > 0) properties.push([property, color])
    }

    properties.push(['box-shadow', style.boxShadow])

    for (const [property, value] of properties) {
      for (const color of colorsIn(value)) {
        if (color[3] === 0) continue

        const rgb = color.slice(0, 3)
        const key = rgb.join(',')
        let kind = null

        if (isAccent(rgb)) {
          kind = null
        } else if (!allowed.has(key)) {
          kind = 'token'
        }

        if (kind === null) continue

        const signature = [kind, property, key, describe(node).name, describe(node).className].join('|')
        if (seen.has(signature)) continue
        seen.add(signature)

        flags.push({ kind, property, color: key, element: describe(node) })
      }
    }
  }

  return flags
})()`

async function collect(driver, surface) {
  const flags = await driver.evaluate(COLLECT_JS)
  console.log(`# audit ${surface} ${JSON.stringify(flags)}`)

  return flags
}

function assertClean(surface, flags) {
  if (flags.length === 0) return

  const lines = flags.map((flag) => {
    const element = flag.element
    return `${flag.kind} ${flag.property} rgb(${flag.color}) on ${element.name} ${element.label} ${element.className}`
  })

  throw new Error(`${surface} color flags:\n${lines.join('\n')}`)
}

async function auditTabs(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Video')
  assertClean('video', await collect(driver, 'video'))

  await gotoTab(driver, 'Image')
  assertClean('image', await collect(driver, 'image'))

  await driver.evaluate(`document.querySelector('[data-jobs-trigger]').click()`)
  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
  assertClean('jobs', await collect(driver, 'jobs'))

  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })

  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker',
  )
  assertClean('model-picker', await collect(driver, 'model-picker'))

  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })

  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(`window.__e2e.exists('[data-endpoint-row]')`, WAIT_MS, 'the settings rows')
  assertClean('settings', await collect(driver, 'settings'))
}

async function auditViewer(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `window.__e2e.all('[aria-label="Open image details"]').length > 0`,
    WAIT_MS,
    'the image history tile',
  )
  await tileClick(driver, 'Open image details')
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the viewer')
  assertClean('viewer', await collect(driver, 'viewer'))

  await driver.evaluate(`(() => {
    const button = document.querySelector('[role="dialog"] [aria-label="Tools"]')
    if (button !== null) button.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Clean up')`,
    WAIT_MS,
    'the clean up menu item',
  )
  await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => {
      return node.innerText.trim() === 'Clean up'
    })
    if (item !== undefined) item.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.exists('[data-clean-up-editor]')`,
    WAIT_MS,
    'the clean up editor',
  )
  assertClean('clean-up', await collect(driver, 'clean-up'))
}

async function auditMask(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e color audit ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'paint the subject')

    await driver.clickLabel('Mask')
    await waitPicker(driver)
    assertClean('picker', await collect(driver, 'picker'))
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
      WAIT_MS,
      'a generation tile for the mask primary',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask reference card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor',
    )
    assertClean('mask', await collect(driver, 'mask'))
  } finally {
    await fetch(`${server.baseUrl}/api/images/${record.id}`, {
      method: 'DELETE',
      headers: { cookie: `upai_session=${server.token}` },
    })
  }
}

const CHIP_CONTRAST_LEVELS = 3
const MENU_CONTRAST_LEVELS = 6

function paintedLuminanceExpression(selector) {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (el === null) return null
    const parse = (value) => {
      const match = value.match(/rgba?\\(([^)]+)\\)/)
      if (match === null) return null
      const parts = match[1].split(',').map(Number)
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1]
    }
    const layers = []
    let node = el
    while (node !== null) {
      const layer = parse(getComputedStyle(node).backgroundColor)
      if (layer !== null && layer[3] > 0) layers.push(layer)
      if (layer !== null && layer[3] >= 1) break
      node = node.parentElement
    }
    let painted = [20, 20, 20]
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const [red, green, blue, alpha] = layers[index]
      painted = [
        red * alpha + painted[0] * (1 - alpha),
        green * alpha + painted[1] * (1 - alpha),
        blue * alpha + painted[2] * (1 - alpha),
      ]
    }
    return (painted[0] + painted[1] + painted[2]) / 3
  })()`
}

async function auditBadgeRows(driver) {
  const rows = await driver.evaluate(`(() => {
    const items = Array.from(
      document.querySelectorAll('[data-radix-popper-content-wrapper] [data-demo-model]'),
    ).filter((row) => row.querySelector('[data-model-badge]') !== null)
    const alphaOf = (row) => {
      const match = getComputedStyle(row).backgroundColor.match(/rgba?\\(([^)]+)\\)/)
      if (match === null) return 0
      const parts = match[1].split(',').map(Number)
      return parts.length > 3 ? parts[3] : 1
    }
    const selected = items.findIndex((row) => alphaOf(row) > 0)
    const plain = items.findIndex((row, index) => index !== selected && alphaOf(row) === 0)
    const hovered = items.findIndex((row, index) => {
      return index !== selected && index !== plain && alphaOf(row) === 0
    })
    if (selected < 0 || plain < 0 || hovered < 0) return null
    items[selected].setAttribute('data-audit-row', 'selected')
    items[plain].setAttribute('data-audit-row', 'plain')
    items[hovered].setAttribute('data-audit-row', 'hovered')
    return items.length
  })()`)

  if (rows === null) {
    throw new Error('the model picker has no badge row in each state')
  }

  const readRow = async (state) => {
    const rowSelector = `[data-audit-row="${state}"]`
    const row = await driver.evaluate(paintedLuminanceExpression(rowSelector))
    const badge = await driver.evaluate(
      paintedLuminanceExpression(`${rowSelector} [data-model-badge]`),
    )

    return { row, badge }
  }

  const selected = await readRow('selected')
  const plain = await readRow('plain')

  await driver.hover('[data-audit-row="hovered"]')
  await driver.waitFor(
    `(() => {
      const row = document.querySelector('[data-audit-row="hovered"]')
      if (row === null) return false
      const match = getComputedStyle(row).backgroundColor.match(/rgba?\\(([^)]+)\\)/)
      if (match === null) return false
      const parts = match[1].split(',').map(Number)
      return (parts.length > 3 ? parts[3] : 1) > 0
    })()`,
    WAIT_MS,
    'the hovered model row fill',
  )
  const hovered = await readRow('hovered')

  const states = [
    ['selected', selected],
    ['plain', plain],
    ['hovered', hovered],
  ]

  for (const [name, value] of states) {
    if (value.row === null || value.badge === null) {
      throw new Error(`the ${name} model row badge is missing`)
    }

    const minimum = value.row + MENU_CONTRAST_LEVELS

    if (value.badge < minimum) {
      throw new Error(
        `model badge ${String(value.badge)} in the ${name} row ${String(value.row)} is under ${String(minimum)}`,
      )
    }
  }

  if (hovered.row <= plain.row + MENU_CONTRAST_LEVELS) {
    throw new Error(
      `the hovered row ${String(hovered.row)} is not above the plain row ${String(plain.row)}`,
    )
  }

  const levels = states.map(([name, value]) => {
    return `${name} ${(value.badge - value.row).toFixed(1)}`
  })

  console.log(`# model badge contrast levels: ${levels.join(', ')}`)
}

async function auditRelations(context) {
  const { driver } = context

  await context.fixture('savedImage')
  await openApp(context)
  await gotoTab(driver, 'Image')

  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the model picker',
  )

  const panel = await driver.evaluate(
    paintedLuminanceExpression('[data-landmark="prompt-bar-surface"]'),
  )
  const popover = await driver.evaluate(
    paintedLuminanceExpression('[data-radix-popper-content-wrapper] > *'),
  )

  if (panel === null || popover === null) {
    throw new Error('the popover or the panel is missing')
  }

  if (popover <= panel) {
    throw new Error(`popover ${String(popover)} is not lighter than the panel ${String(panel)}`)
  }

  const pageTwo = await driver.evaluate(`(() => {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-page-2').trim()
    const match = raw.match(/#([0-9a-f]{6})/i)
    if (match === null) return null
    const value = Number.parseInt(match[1], 16)
    return ((value >> 16) & 255) / 3 + ((value >> 8) & 255) / 3 + (value & 255) / 3
  })()`)

  if (pageTwo !== null && popover <= pageTwo) {
    throw new Error(`popover ${String(popover)} is not above page two ${String(pageTwo)}`)
  }

  const icon = await driver.evaluate(
    paintedLuminanceExpression('[data-radix-popper-content-wrapper] [data-model-icon]'),
  )

  if (icon === null) {
    throw new Error('the model icon tile is missing')
  }

  if (icon <= popover) {
    throw new Error(`model icon tile ${String(icon)} is not above the menu ${String(popover)}`)
  }

  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })

  await gotoTab(driver, 'Video')
  await driver.waitFor(`window.__e2e.exists('[data-prompt-card]')`, WAIT_MS, 'the prompt card')

  await driver.click('[data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-radix-popper-content-wrapper]')`,
    WAIT_MS,
    'the video model picker',
  )

  await auditBadgeRows(driver)

  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })

  const card = await driver.evaluate(paintedLuminanceExpression('[data-prompt-card]'))
  const audio = await driver.evaluate(
    paintedLuminanceExpression('[data-prompt-card] [data-prompt-chip="audio"]'),
  )
  const seed = await driver.evaluate(
    paintedLuminanceExpression('[data-prompt-card] [data-prompt-chip="seed"]'),
  )
  if (card === null || audio === null || seed === null) {
    throw new Error('a prompt card chip is missing')
  }

  const minimum = card + CHIP_CONTRAST_LEVELS

  if (audio < minimum) {
    throw new Error(`audio chip ${String(audio)} is under ${String(minimum)} over its card`)
  }

  if (seed < minimum) {
    throw new Error(`seed chip ${String(seed)} is under ${String(minimum)} over its card`)
  }
}

function onlyDownloadButton() {
  return `(() => {
    const row = window.__e2e.all('[data-storage-section] [data-model-row]').find((node) => {
      return Array.from(node.querySelectorAll('button')).some((button) => {
        return button.innerText.trim() === 'Download'
      })
    })
    if (row === undefined) return false
    const button = Array.from(row.querySelectorAll('button')).find((node) => {
      return node.innerText.trim() === 'Download'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`
}

async function auditToast(context) {
  const { driver } = context

  await gotoTab(driver, 'Video')
  await setPrompt(driver, 'toast surfaces')
  await driver.click('[data-clear-draft]')
  await driver.waitFor(
    `window.__e2e.exists('[data-sonner-toaster] [data-sonner-toast]')`,
    WAIT_MS,
    'the toast',
  )
  assertClean('toast', await collect(driver, 'toast'))
}

async function auditConfirm(context, failed) {
  const { driver } = context
  const outputId = failed.outputs[0].id

  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  await driver.waitFor(
    `document.body.innerText.includes('Generation failed')`,
    WAIT_MS,
    'the failed tile',
  )
  await driver.evaluate(`(() => {
    const tile = document.querySelector('#history-item-${outputId}')
    const button = tile === null ? null : tile.querySelector('[aria-label="Delete"]')
    if (button !== null) button.click()
  })()`)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the delete confirm')
  assertClean('confirm', await collect(driver, 'confirm'))
  await driver.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' })
  await driver.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' })
  await driver.waitFor(`!window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the confirm to close')
}

async function auditDownload(context) {
  const { driver } = context

  await clickLabelPrefix(driver, 'Settings')
  await driver.waitFor(
    `window.__e2e.exists('[data-storage-section] [data-model-row]')`,
    WAIT_MS,
    'the storage rows',
  )
  const isOpen = await driver.evaluate(onlyDownloadButton())

  if (!isOpen) {
    console.log('# audit download skipped, every model is installed')

    return
  }

  await driver.waitFor(
    `window.__e2e.all('[role="dialog"]').some((node) => node.innerText.includes('Download'))`,
    WAIT_MS,
    'the download dialog',
  )
  assertClean('download', await collect(driver, 'download'))
}

async function auditDialogs(context) {
  const failed = await context.fixture('failedImage')
  await openApp(context)
  await auditToast(context)
  await auditConfirm(context, failed)
  await auditDownload(context)
}

export const widths = [1440]

export const globs = ['src/ui/**', 'src/features/**', 'src/app/globals.css']

export const colorAuditCases = [
  { name: 'color-audit/tabs', run: auditTabs },
  { name: 'color-audit/viewer', run: auditViewer },
  { name: 'color-audit/mask', run: auditMask },
  { name: 'color-audit/relations', run: auditRelations },
  { name: 'color-audit/dialogs', run: auditDialogs },
]
