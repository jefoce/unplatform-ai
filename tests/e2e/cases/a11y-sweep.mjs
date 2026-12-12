import { gotoTab, openApp, openImagePicker, setView, tileClick } from '../lib/dom.mjs'
import { installBuiltinModel, seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const WATCH_MS = 15_000

const SNAPSHOT_SCRIPT = `(() => {
  const isVisible = (node) =>
    node.getClientRects().length > 0 && node.closest('[inert]') === null
  const textOf = (node) => (node.innerText ?? '').trim()
  const nameOf = (node) => {
    const label = node.getAttribute('aria-label')
    if (label !== null && label.trim() !== '') return label.trim()
    const labelledBy = node.getAttribute('aria-labelledby')
    if (labelledBy !== null) {
      const target = labelledBy
        .split(/\\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
        .trim()
      if (target !== '') return target
    }
    const title = node.getAttribute('title')
    if (title !== null && title.trim() !== '') return title.trim()
    return textOf(node)
  }
  const hasReason = (node) => {
    if ((node.getAttribute('title') ?? '').trim() !== '') return true
    const describedBy = node.getAttribute('aria-describedby')
    if (describedBy === null) return false
    return describedBy
      .split(/\\s+/)
      .some((id) => (document.getElementById(id)?.textContent ?? '').trim() !== '')
  }
  const isDisabled = (node) =>
    node.disabled === true ||
    node.getAttribute('aria-disabled') === 'true' ||
    (node.closest('[aria-disabled="true"]') !== null && node.closest('button') === node)
  const isIconOnly = (node) => {
    const tag = node.tagName.toLowerCase()
    if (tag !== 'button' && node.getAttribute('role') !== 'button') return false
    if (textOf(node) !== '') return false
    return node.querySelector('svg, img') !== null
  }
  return [...document.querySelectorAll('button, [role="button"], input, select, textarea, [role="radio"], [role="option"]')]
    .filter(isVisible)
    .map((node) => {
      return {
        label: nameOf(node) || node.tagName.toLowerCase(),
        isDisabled: isDisabled(node),
        hasReason: hasReason(node),
        isIconOnly: isIconOnly(node),
        hasAccessibleName: nameOf(node) !== '',
      }
    })
})()`

/**
 * Pure audit used by the case and by the unit test.
 * A disabled control needs a reason, an icon-only button needs a name.
 */
export function auditSnapshot(nodes) {
  const issues = []

  for (const node of nodes) {
    if (node.isDisabled && !node.hasReason) {
      issues.push(`${node.label} is disabled without a reason`)
    }

    if (node.isIconOnly && !node.hasAccessibleName) {
      issues.push(`${node.label} has no accessible name`)
    }
  }

  return issues
}

/**
 * A visible modal dialog must set aria-modal. Popper popovers and hidden dialogs are exempt.
 */
export function auditDialogs(dialogs) {
  const issues = []

  for (const dialog of dialogs) {
    if (!dialog.isVisible || dialog.isPopper) {
      continue
    }

    if (!dialog.hasModal) {
      issues.push(`${dialog.label} dialog is missing aria-modal`)
    }
  }

  return issues
}

const DIALOG_SCRIPT = `(() => {
  return [...document.querySelectorAll('[role="dialog"]')].map((node) => {
    const label = node.getAttribute('aria-label')
    return {
      label: label !== null && label.trim() !== '' ? label.trim() : 'Untitled',
      isVisible: node.getClientRects().length > 0,
      isPopper: node.closest('[data-radix-popper-content-wrapper]') !== null,
      hasModal: node.getAttribute('aria-modal') === 'true',
    }
  })
})()`

async function sweep(driver, surface) {
  const issues = auditSnapshot(await driver.evaluate(SNAPSHOT_SCRIPT))

  if (issues.length > 0) {
    throw new Error(`${surface}: ${issues.join('; ')}`)
  }

  const dialogIssues = auditDialogs(await driver.evaluate(DIALOG_SCRIPT))

  if (dialogIssues.length > 0) {
    throw new Error(`${surface}: ${dialogIssues.join('; ')}`)
  }
}

async function openTrigger(driver, selector) {
  const found = await driver.evaluate(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((entry) => entry.getClientRects().length > 0 && entry.closest('[inert]') === null)
    if (node === undefined) return false
    node.click()
    return true
  })()`)

  if (!found) {
    throw new Error(`The ${selector} trigger is missing`)
  }

  await driver.waitForIdle()
}

async function selectRecord(driver, prompt) {
  const clicked = await driver.evaluate(`(() => {
    const box = window.__e2e.all('[role="checkbox"]').find((node) => {
      return (node.getAttribute('aria-label') ?? '').includes(${JSON.stringify(prompt)})
    })
    if (box === undefined) return false
    box.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The seeded image checkbox is missing')
  }

  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify('1 selected')})`,
    WATCH_MS,
    'the selection count',
  )
}

async function a11ySweepCase(context) {
  const { driver, server } = context
  const prompt = `e2e a11y ${String(Date.now())}`
  const record = await seedImage(server, prompt)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  try {
    await installBuiltinModel(server, 'realesr-x4v3')
    await openApp(context)

    await sweep(driver, 'video tab')

    await openTrigger(driver, '[aria-label^="Duration "]')
    await sweep(driver, 'duration popover')
    await driver.pressKey('Escape')

    await openTrigger(driver, '[aria-label^="Aspect ratio"]')
    await sweep(driver, 'aspect popover')
    await driver.pressKey('Escape')

    await openTrigger(driver, '[aria-label^="Resolution "]')
    await sweep(driver, 'resolution popover')
    await driver.pressKey('Escape')

    await openTrigger(driver, '[data-header-actions] button[aria-busy]')
    await sweep(driver, 'credits popover')
    await driver.pressKey('Escape')

    await openTrigger(driver, '[data-model-chip]')
    await sweep(driver, 'model picker')
    await driver.pressKey('Escape')

    await gotoTab(driver, 'Image')
    await sweep(driver, 'image tab')

    await openTrigger(driver, '[data-landmark="filter-trigger"]')
    await sweep(driver, 'filter menu')
    await driver.pressKey('Escape')

    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output?.id ?? record.id}')`,
      WAIT_MS,
      'the seeded image tile',
    )
    await sweep(driver, 'image grid')

    await openTrigger(driver, '[data-jobs-trigger]')
    await sweep(driver, 'jobs popover')
    await driver.pressKey('Escape')

    await openTrigger(driver, '[aria-label^="Settings"]')
    await driver.waitFor(
      `document.querySelector('[role="dialog"]') !== null`,
      WATCH_MS,
      'the settings dialog',
    )
    const before = await driver.evaluate(
      `document.querySelectorAll('[id^="history-item-"]').length`,
    )
    await sweep(driver, 'settings')
    await driver.pressKey('Escape')
    await driver.waitFor(
      `document.querySelector('[role="dialog"]') === null`,
      WATCH_MS,
      'settings to close on Escape',
    )
    const after = await driver.evaluate(`document.querySelectorAll('[id^="history-item-"]').length`)

    if (before !== after) {
      throw new Error('Closing settings deleted a history item')
    }

    await openImagePicker(driver)
    await sweep(driver, 'picker')
    await driver.pressKey('Escape')

    await tileClick(driver, 'Open image details')
    await driver.waitFor(
      `document.querySelector('[role="dialog"]') !== null`,
      WATCH_MS,
      'the viewer',
    )
    await sweep(driver, 'viewer')

    await openTrigger(driver, '[aria-label="Tools"]')
    await sweep(driver, 'tools menu')

    await openTrigger(driver, '[data-tools-entry="upscale"]')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WATCH_MS,
      'the upscale menu',
    )
    await sweep(driver, 'upscale menu')
    await driver.pressKey('Escape')
    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WATCH_MS,
      'the upscale menu to close',
    )

    await driver.mouseClick('[role="dialog"] [aria-label="More actions"]')
    await driver.waitFor(
      `document.querySelector('[role="menu"]') !== null`,
      WATCH_MS,
      'the details actions menu',
    )
    await sweep(driver, 'details actions')
    await driver.pressKey('Escape')
    await driver.pressKey('Escape')

    await selectRecord(driver, prompt)
    await driver.waitFor(
      `document.querySelector('[role="toolbar"]') !== null`,
      WATCH_MS,
      'the selection toolbar',
    )
    await sweep(driver, 'selection toolbar')

    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-selection-upscale]')
        return button !== null && !button.disabled
      })()`,
      WATCH_MS,
      'the selection upscale action',
    )
    await openTrigger(driver, '[data-selection-upscale]')
    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      WATCH_MS,
      'the selection upscale popover',
    )
    await sweep(driver, 'selection upscale')
    await driver.pressKey('Escape')
    await driver.pressKey('Escape')
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/**']

export const a11ySweepCases = [
  {
    name: 'a11y/surface-sweep',
    run: a11ySweepCase,
  },
]
