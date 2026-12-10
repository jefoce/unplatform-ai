import { gotoTab, openApp, openImagePicker, setView, tileClick } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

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
    return false
  }

  await driver.waitForIdle()

  return true
}

async function a11ySweepCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e a11y ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  try {
    await openApp(context)

    await sweep(driver, 'video tab')

    if (await openTrigger(driver, '[data-model-chip]')) {
      await sweep(driver, 'model picker')
      await driver.pressKey('Escape')
    }

    await gotoTab(driver, 'Image')
    await sweep(driver, 'image tab')

    if (await openTrigger(driver, '[data-landmark="filter-trigger"]')) {
      await sweep(driver, 'filter menu')
      await driver.pressKey('Escape')
    }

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

    if (await openTrigger(driver, '[aria-label="Settings"]')) {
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
      const after = await driver.evaluate(
        `document.querySelectorAll('[id^="history-item-"]').length`,
      )

      if (before !== after) {
        throw new Error('Closing settings deleted a history item')
      }
    }

    await openImagePicker(driver)
    await sweep(driver, 'picker')
    await driver.pressKey('Escape')

    if (await openTrigger(driver, '[aria-label="Tools"]')) {
      await sweep(driver, 'tools menu')

      if (await openTrigger(driver, '[data-tools-entry="upscale"]')) {
        await driver.waitFor(
          `window.__e2e.exists('[data-upscale-popover]')`,
          WATCH_MS,
          'the upscale menu',
        )
        await sweep(driver, 'upscale menu')
        await driver.pressKey('Escape')
      }
    }

    await driver.pressKey('Escape')

    await tileClick(driver, 'Open image details')
    await driver.waitFor(
      `document.querySelector('[role="dialog"]') !== null`,
      WATCH_MS,
      'the viewer',
    )
    await sweep(driver, 'viewer')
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
