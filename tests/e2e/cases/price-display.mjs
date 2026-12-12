import { gotoTab, openApp } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const TOOL_WAIT_MS = 60_000
const POLL_MS = 250

async function selectFlux31(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('FLUX 3.1 Image'))`,
    WAIT_MS,
    'the FLUX 3.1 Image model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('FLUX 3.1 Image'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No FLUX 3.1 Image model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function select768(driver) {
  await driver.evaluate(`(() => {
    const chip = window.__e2e.all('button').find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Resolution:')
    })
    if (chip !== undefined) chip.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="radio"]').some((node) => node.innerText.trim().startsWith('768'))`,
    WAIT_MS,
    'the 768 resolution option',
  )

  const selected = await driver.evaluate(`(() => {
    const option = window.__e2e.all('[role="radio"]').find((node) => node.innerText.trim().startsWith('768'))
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No 768 resolution option')
  }
}

async function selectSunburst(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('Sunburst'))`,
    WAIT_MS,
    'the Sunburst model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('Sunburst'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No Sunburst model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function selectOption(driver, label, optionText) {
  await driver.evaluate(`(() => {
    const chip = window.__e2e.all('button').find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(`${label}:`)})
    })
    if (chip !== undefined) chip.click()
  })()`)
  await driver.waitFor(
    `window.__e2e.all('[role="radio"]').some((node) => node.innerText.trim().startsWith(${JSON.stringify(optionText)}))`,
    WAIT_MS,
    `the ${optionText} ${label} option`,
  )

  const selected = await driver.evaluate(`(() => {
    const option = window.__e2e.all('[role="radio"]').find((node) => {
      return node.innerText.trim().startsWith(${JSON.stringify(optionText)})
    })
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!selected) {
    throw new Error(`No ${optionText} ${label} option`)
  }
}

async function sunburstSubCentCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectSunburst(driver)
  await selectOption(driver, 'Quality', 'Low')
  await selectOption(driver, 'Aspect', '1:1')

  await driver.waitFor(
    `(/\\$0\\.008(?!\\d)/).test(document.querySelector('[data-image-prompt-bar]')?.innerText ?? '')`,
    WAIT_MS,
    'the Sunburst Low 1:1 estimate at three decimals',
  )

  const text = await driver.evaluate(`document.querySelector('[data-image-prompt-bar]').innerText`)

  if (text.includes('$0.00834')) {
    throw new Error(`The Sunburst estimate kept five decimals: ${text}`)
  }
}

async function flux31SubCentCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await selectFlux31(driver)
  await select768(driver)

  await driver.waitFor(
    `document.querySelector('[data-image-prompt-bar]')?.innerText.includes('$0.008') === true`,
    WAIT_MS,
    'the 768 sub-cent price on the image prompt bar',
  )

  const text = await driver.evaluate(`document.querySelector('[data-image-prompt-bar]').innerText`)

  if (text.includes('$0.00 ')) {
    throw new Error(`The 768 price rounded away: ${text}`)
  }
}

export const widths = [1440]

export const globs = ['src/core/pricing/**', 'src/features/image-generator/**']

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function waitTool(server, id) {
  const deadline = Date.now() + TOOL_WAIT_MS

  while (Date.now() < deadline) {
    const record = await server.api(`/api/tools/${id}`)

    if (record.status === 'completed') {
      return record
    }

    if (record.status === 'failed' || record.status === 'cancelled') {
      throw new Error(`The tool run ${id} ended ${record.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`The tool run ${id} timed out`)
}

async function localUpscaleCardCase(context) {
  const { server, driver } = context
  const record = await seedImage(server, `e2e local upscale ${String(Date.now())}`)
  const source = { recordKind: 'image', recordId: record.id }

  const warm = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'remove_background',
      engine: 'builtin',
      source,
      fromVersionId: null,
      inputs: { edge: 'soft' },
      origin: { kind: 'tool', tool: 'remove_background', options: {} },
      destination: 'version',
    }),
  })

  await waitTool(server, warm.id)

  const before = await server.api(`/api/edits/${record.id}`)
  const parent = before.versions[before.versions.length - 1]
  const run = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'upscale',
      engine: 'builtin',
      source,
      fromVersionId: parent.id,
      inputs: { scale: 2 },
      origin: { kind: 'tool', tool: 'upscale', options: {} },
      destination: 'new-item',
    }),
  })

  const finished = await waitTool(server, run.id)
  const saved = await server.api(`/api/images/${finished.savedAs}`)
  const outputId = saved.outputs[0]?.id

  if (typeof outputId !== 'string') {
    throw new Error('The local upscale saved no output')
  }

  await openApp(context)
  await gotoTab(driver, 'Image')
  await driver.waitFor(
    `window.__e2e.exists('#history-item-${outputId}')`,
    WAIT_MS,
    'the saved upscale tile',
  )

  const opened = await driver.evaluate(`(() => {
    const row = document.querySelector('#history-item-${outputId}')
    const button = row?.querySelector('[role="button"][aria-label="Open image details"]')
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!opened) {
    throw new Error('The saved upscale tile has no open details control')
  }

  const cardPanel = `document.querySelector('[role="dialog"] [data-details-panel]')`

  await driver.waitFor(
    `${cardPanel}?.innerText.includes('Free') === true`,
    WAIT_MS,
    'the local upscale card to show Free',
  )

  const text = await driver.evaluate(`${cardPanel}.innerText`)

  if (text.includes('Unknown') || text.includes('$0.00')) {
    throw new Error(`The local upscale card read ${text}`)
  }
}

export const priceDisplayCases = [
  {
    name: 'pricing/klein-768-sub-cent',
    run: flux31SubCentCase,
    needsSeed: false,
  },
  {
    name: 'pricing/sunburst-low-sub-cent',
    run: sunburstSubCentCase,
    needsSeed: false,
  },
  {
    name: 'pricing/local-upscale-card',
    run: localUpscaleCardCase,
    needsSeed: false,
    serverEnv: { OPENROUTER_MOCK: '1' },
  },
]
