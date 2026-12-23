import { captureDpr2, gotoTab, openApp } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'
import { assertVideoToolSettingsFit } from '../lib/video-tool-settings.mjs'

const WAIT_MS = 60_000
const HEIGHT_TOLERANCE = 1
const TOOLTIP_MS = 5_000

const TOOLS = [
  {
    kind: 'smooth_motion',
    prefixes: ['Tool model', 'Mode:'],
    switches: [{ prefix: 'Mode:', pick: '4x', expected: 'Mode: 4x' }],
  },
  {
    kind: 'upscale',
    prefixes: ['Tool model', 'Target:'],
    switches: [{ prefix: 'Target:', pick: '4x', expected: 'Target: 4x' }],
  },
  {
    kind: 'restore',
    prefixes: ['Tool model'],
    modelPick: 'Denoise',
  },
  {
    kind: 'depth_map',
    prefixes: ['Detail:', 'Depth:'],
    switches: [
      { prefix: 'Detail:', pick: 'High', expected: 'Detail: High' },
      { prefix: 'Depth:', pick: 'Near dark', expected: 'Depth: Near dark' },
    ],
  },
  {
    kind: 'remove_background',
    prefixes: ['Tool model', 'Edge:'],
    switches: [{ prefix: 'Edge:', pick: 'Hard', expected: 'Edge: Hard edge' }],
  },
]

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function clickVisible(driver, selector) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all(${JSON.stringify(selector)}).find((entry) => entry.getClientRects().length > 0)
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `a visible ${selector}`,
  )
}

async function openToolPicker(driver, kind) {
  await clickVisible(driver, '[data-generator-panel] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[data-tool-picker-row=${JSON.stringify(kind)}]')`,
    WAIT_MS,
    `the ${kind} picker row`,
  )
  await clickVisible(driver, `[data-tool-picker-row="${kind}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-mode]')`,
    WAIT_MS,
    `the ${kind} video tool mode`,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-video-tool-settings] button[aria-haspopup="dialog"]')`,
    WAIT_MS,
    `the ${kind} tool settings`,
  )
}

async function clickChip(driver, prefix) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[data-video-tool-settings] button[aria-label]').find((node) => {
      return node.getClientRects().length > 0 && (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(prefix)})
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No visible chip starting with ${prefix}`)
  }
}

async function clickText(driver, text) {
  await driver.waitFor(
    `(() => {
      const node = window.__e2e.all('button, [role="radio"], [role="menuitem"], [role="option"]').find((entry) => {
        return entry.getClientRects().length > 0 && (entry.innerText ?? '').trim().startsWith(${JSON.stringify(text)})
      })
      if (node === undefined) return false
      node.click()
      return true
    })()`,
    WAIT_MS,
    `the ${text} option`,
  )
}

async function waitForChip(driver, expected, label) {
  await driver.waitFor(
    `(() => {
      return window.__e2e.all('[data-video-tool-settings] button[aria-label]').some((node) => {
        return node.getClientRects().length > 0 && node.getAttribute('aria-label') === ${JSON.stringify(expected)}
      })
    })()`,
    WAIT_MS,
    label,
  )
}

async function closeTooltip(driver) {
  await driver.pressKey('Escape')
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').length === 0`,
    TOOLTIP_MS,
    'the tooltip to close',
  )
}

async function assertChipTooltip(driver, params) {
  const { ariaLabel, expected, label } = params
  const selector = `[data-video-tool-settings] button[aria-label=${JSON.stringify(ariaLabel)}]`
  await driver.hover(selector)
  await driver.waitFor(
    `window.__e2e.all('[role="tooltip"]').some((node) => (node.textContent ?? '').includes(${JSON.stringify(expected)}))`,
    TOOLTIP_MS,
    `${label}: tooltip ${JSON.stringify(expected)}`,
  )
  await closeTooltip(driver)
}

async function readChips(driver) {
  return driver.evaluate(`(() => {
    const root = document.querySelector('[data-video-tool-settings]')
    if (root === null) return null
    const buttons = [...root.querySelectorAll('button[aria-haspopup="dialog"]')].filter((node) => {
      return node.getClientRects().length > 0
    })
    return buttons.map((button) => {
      const rect = button.getBoundingClientRect()
      const first = button.firstElementChild
      const row = button.parentElement
      return {
        ariaLabel: button.getAttribute('aria-label') ?? '',
        text: (button.innerText ?? '').trim(),
        title: button.getAttribute('title') ?? '',
        height: Math.round(rect.height * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        gap: row === null ? null : Number.parseFloat(getComputedStyle(row).columnGap),
        hasIcon: first !== null && (first.querySelector('svg') !== null || first.querySelector('[data-endpoint-badge]') !== null),
      }
    })
  })()`)
}

async function assertToolChips(driver, params) {
  const { tool, durationHeight, generationGap } = params
  const chips = await readChips(driver)

  if (chips === null || chips.length === 0) {
    throw new Error(`${tool.kind}: no tool setting chips`)
  }

  for (const prefix of tool.prefixes) {
    const found = chips.some((chip) => {
      return chip.ariaLabel.startsWith(prefix)
    })

    if (!found) {
      throw new Error(`${tool.kind}: no ${prefix} chip in ${JSON.stringify(chips)}`)
    }
  }

  for (const chip of chips) {
    if (!chip.hasIcon) {
      throw new Error(`${tool.kind}: ${chip.ariaLabel} chip has no icon`)
    }

    if (Math.abs(chip.height - durationHeight) > HEIGHT_TOLERANCE) {
      throw new Error(
        `${tool.kind}: ${chip.ariaLabel} chip height ${String(chip.height)} differs from Duration ${String(durationHeight)}`,
      )
    }

    if (chip.gap === null || Math.abs(chip.gap - generationGap) > HEIGHT_TOLERANCE) {
      throw new Error(
        `${tool.kind}: chip row gap ${String(chip.gap)} differs from the generation row ${String(generationGap)}`,
      )
    }

    if (chip.text === '' || chip.text.includes(': ')) {
      throw new Error(
        `${tool.kind}: chip ${chip.ariaLabel} shows a full label ${JSON.stringify(chip.text)}`,
      )
    }

    const expectedTooltip =
      chip.ariaLabel === 'Tool model'
        ? `Tool model: ${chip.title === '' ? chip.text : chip.title}`
        : chip.ariaLabel

    if (!/^[^:]+: .+/.test(expectedTooltip)) {
      throw new Error(`${tool.kind}: chip ${chip.ariaLabel} has no setting value tooltip`)
    }

    await assertChipTooltip(driver, {
      ariaLabel: chip.ariaLabel,
      expected: expectedTooltip,
      label: `${tool.kind} ${String(chip.width)}px chip`,
    })
  }

  if (chips.length > 1) {
    const firstWidth = chips[0].width

    for (const chip of chips.slice(1)) {
      if (Math.abs(chip.width - firstWidth) > HEIGHT_TOLERANCE) {
        throw new Error(
          `${tool.kind}: ${chip.ariaLabel} width ${String(chip.width)} differs from ${chips[0].ariaLabel} width ${String(firstWidth)}`,
        )
      }
    }
  }

  await assertVideoToolSettingsFit(driver, `video-tool-settings-chips/${tool.kind}`)

  return chips
}

async function switchChoice(driver, item) {
  await clickChip(driver, item.prefix)
  await clickText(driver, item.pick)
  await waitForChip(driver, item.expected, `the ${item.expected} chip`)
}

async function switchModel(driver, pick) {
  await clickVisible(driver, '[data-video-tool-settings] [aria-label="Tool model"]')
  await driver.waitFor(
    `window.__e2e.exists('[role="radiogroup"][aria-label="Model"] [data-model-option]')`,
    WAIT_MS,
    'the model list',
  )
  await clickText(driver, pick)
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[data-video-tool-settings] [aria-label="Tool model"]')
      return button !== null && (button.innerText ?? '').includes(${JSON.stringify(pick)})
    })()`,
    WAIT_MS,
    `the ${pick} model chip`,
  )
  const title = await driver.evaluate(`(() => {
    const button = document.querySelector('[data-video-tool-settings] [aria-label="Tool model"]')
    return button === null ? '' : (button.getAttribute('title') ?? '')
  })()`)
  await assertChipTooltip(driver, {
    ariaLabel: 'Tool model',
    expected: `Tool model: ${title === '' ? pick : title}`,
    label: `video tool model after picking ${pick}`,
  })
}

async function readReferenceMetrics(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-settings-row] button[aria-label^="Duration "]')`,
    WAIT_MS,
    'the generation settings row',
  )

  return driver.evaluate(`(() => {
    const row = document.querySelector('[data-settings-row]')
    const button = [...document.querySelectorAll('[data-settings-row] button[aria-label]')].find((node) => {
      return node.getClientRects().length > 0 && (node.getAttribute('aria-label') ?? '').startsWith('Duration ')
    })
    if (row === null || button === undefined) return null
    const rect = button.getBoundingClientRect()
    return {
      durationHeight: Math.round(rect.height * 100) / 100,
      generationGap: Number.parseFloat(getComputedStyle(row).columnGap),
    }
  })()`)
}

async function videoToolSettingsChipsCase(context) {
  const { driver, server, width, height } = context
  const record = await seedVideo(server, `e2e video tool settings chips ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    await openApp(context)
    await gotoTab(driver, 'Video')

    const metrics = await readReferenceMetrics(driver)

    if (metrics === null) {
      throw new Error('No Duration chip to measure')
    }

    for (const tool of TOOLS) {
      await openToolPicker(driver, tool.kind)
      await assertToolChips(driver, {
        tool,
        durationHeight: metrics.durationHeight,
        generationGap: metrics.generationGap,
      })
      await captureDpr2({
        driver,
        width,
        height,
        name: `video-tool-settings-chips-${tool.kind}-${String(width)}`,
      })

      for (const item of tool.switches ?? []) {
        await switchChoice(driver, item)
      }

      if (tool.modelPick !== undefined) {
        await switchModel(driver, tool.modelPick)
      }

      await sleep(100)
    }

    console.log(`video tool settings chips ${String(width)} ok`)
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/generator/panel/**',
  'src/features/generator/generate/**',
  'src/features/generator/options/**',
  'src/ui/OptionPopover.tsx',
]

export const videoToolSettingsChipCases = [
  {
    name: 'tools/video-tool-settings-chips',
    run: videoToolSettingsChipsCase,
  },
]
