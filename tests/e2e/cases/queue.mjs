import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 120_000
const POLL_MS = 200
const TERMINAL = new Set(['completed', 'failed', 'cancelled'])

const EXPECTED = [
  { role: 'upscale', label: 'Upscale' },
  { role: 'remove_background', label: 'Remove background' },
  { role: 'restore', label: 'Restore' },
]

const EXPECTED_LABELS = EXPECTED.map((expected) => {
  return expected.label
})

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function tileOf(id) {
  return `#history-item-${id}`
}

function savedOutput(record) {
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  return output
}

async function openViewer(driver, outputId) {
  const tile = tileOf(outputId)

  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the image tile')
  await driver.click(`${tile} [role="button"]`)
  await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
}

async function chooseTool(driver, label, panel) {
  await driver.clickLabel('Tools')
  await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')

  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (item === undefined || item.disabled) {
      return false
    }
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`The ${label} menu item is not usable`)
  }

  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(panel)})`,
    WAIT_MS,
    `the ${label} panel`,
  )
}

async function clickRun(driver, panel, selector) {
  await driver.waitFor(
    `(() => {
      const button = document.querySelector(${JSON.stringify(`${panel} ${selector}`)})
      return button !== null && button.disabled === false
    })()`,
    WAIT_MS,
    `the ${selector} run button`,
  )
  await driver.click(`${panel} ${selector}`)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-edit-run]')`,
    WAIT_MS,
    'the run to start',
  )
}

async function closePanel(driver, panel) {
  // Escape cancels a running tool, so close the popover through its trigger instead.
  const isOpen = await driver.evaluate(`window.__e2e.exists(${JSON.stringify(panel)})`)

  if (isOpen) {
    await driver.clickLabel('Tools')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(panel)})`,
    WAIT_MS,
    `the ${panel} to close`,
  )
}

async function closeViewer(driver) {
  if (!(await driver.evaluate(`window.__e2e.exists('[aria-label="Tools"]')`))) {
    return
  }

  await driver.pressKey('Escape')
  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Tools"]')`,
    WAIT_MS,
    'the viewer to close',
  )
}

async function jobRowTitles(driver) {
  return driver.evaluate(`[...document.querySelectorAll('[data-job-row]')].map((row) => {
    const title = row.querySelector('span.truncate')
    return title === null ? '' : title.innerText.trim()
  })`)
}

async function waitForJobsPopover(driver) {
  const clicked = await driver.evaluate(`(() => {
    const trigger = window.__e2e.all('[data-jobs-trigger]').find((node) => node.getClientRects().length > 0)
    if (trigger === undefined) return false
    trigger.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No visible jobs trigger')
  }

  await driver.waitFor(`window.__e2e.exists('[data-jobs-popover]')`, WAIT_MS, 'the jobs popover')
}

function toolMatches(tool, expected, recordA, recordB) {
  const recordId = expected.role === 'remove_background' ? recordB.id : recordA.id
  const source = tool.source

  if (source === null || typeof source !== 'object') {
    return false
  }

  return tool.role === expected.role && source.recordId === recordId
}

async function waitForFinishOrder(server, recordA, recordB) {
  const startedAt = Date.now()
  const finished = []

  while (finished.length < EXPECTED.length) {
    if (Date.now() - startedAt > WAIT_MS) {
      throw new Error(`Tool runs did not finish in time: ${finished.join(',')}`)
    }

    const tools = await server.api('/api/tools')

    for (const expected of EXPECTED) {
      if (finished.includes(expected.role)) {
        continue
      }

      const match = tools.find((tool) => {
        return toolMatches(tool, expected, recordA, recordB)
      })

      if (match !== undefined && TERMINAL.has(match.status)) {
        finished.push(expected.role)
      }
    }

    if (finished.length < EXPECTED.length) {
      await sleep(POLL_MS)
    }
  }

  return finished
}

async function queueCase(context) {
  const { driver, server } = context
  const recordA = await seedImage(server, `e2e queue A ${String(Date.now())}`)
  const recordB = await seedImage(server, `e2e queue B ${String(Date.now())}`)
  const outputA = savedOutput(recordA).id
  const outputB = savedOutput(recordB).id

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    await openViewer(driver, outputA)
    await chooseTool(driver, 'Upscale', '[data-upscale-popover]')
    await clickRun(driver, '[data-upscale-popover]', '[data-upscale-run]')
    await closePanel(driver, '[data-upscale-popover]')
    await closeViewer(driver)

    await openViewer(driver, outputB)
    await chooseTool(driver, 'Remove background', '[data-matting-popover]')
    await clickRun(driver, '[data-matting-popover]', '[data-matting-run]')
    await closePanel(driver, '[data-matting-popover]')
    await closeViewer(driver)

    await openViewer(driver, outputA)
    await chooseTool(driver, 'Restore', '[data-restore-panel]')
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-restore-panel] [data-tool-primary]')
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'the Restore run button',
    )
    await driver.evaluate(`(() => {
      const button = document.querySelector('[data-restore-panel] [data-tool-primary]')
      button.click()
    })()`)
    await closePanel(driver, '[data-restore-panel]')
    await closeViewer(driver)

    await waitForJobsPopover(driver)
    await driver.waitFor(
      `(() => {
        const titles = [...document.querySelectorAll('[data-job-row] span.truncate')].map((node) => {
          return node.innerText.trim()
        })
        return ${JSON.stringify(EXPECTED_LABELS)}.every((label) => titles.includes(label))
      })()`,
      WAIT_MS,
      'the three job rows',
    )

    const titles = (await jobRowTitles(driver)).filter((title) => {
      return EXPECTED_LABELS.includes(title)
    })
    const order = EXPECTED_LABELS

    if (titles.join('|') !== order.join('|')) {
      throw new Error(`The jobs popover order is ${titles.join(',')}`)
    }

    await driver.pressKey('Escape')

    const finished = await waitForFinishOrder(server, recordA, recordB)
    const finishedOrder = EXPECTED.map((expected) => {
      return expected.role
    })

    if (finished.join('|') !== finishedOrder.join('|')) {
      throw new Error(`The tool runs finished as ${finished.join(',')}`)
    }

    console.log(`# tool queue order ${titles.join(', ')}`)
  } finally {
    await server.api(`/api/images/${recordA.id}`, { method: 'DELETE' }).catch(() => null)
    await server.api(`/api/images/${recordB.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/list/**',
  'src/features/generator/generate/**',
  'src/server/jobs/tool-run-local.ts',
]

export const queueCases = [
  {
    name: 'tools/queue',
    run: queueCase,
    serverEnv: { E2E_TOOL_RUN_HOLD_MS: '4000' },
  },
]
