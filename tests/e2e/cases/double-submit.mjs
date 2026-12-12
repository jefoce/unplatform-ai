import { gotoTab, openApp, setPrompt, setView } from '../lib/dom.mjs'
import { seedFailedImage, seedImage } from '../lib/server.mjs'

const WAIT_MS = 30_000
const GENERATE_BUTTON = '[data-image-prompt-bar] [data-landmark="generate-action"] button'
// The prompt editor submits on Meta+Enter on macOS and Control+Enter elsewhere.
const SUBMIT_MODIFIERS = process.platform === 'darwin' ? 4 : 2

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function chooseUpscale(driver) {
  const clicked = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
    if (item === undefined || item.disabled) return false
    item.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('The Upscale menu item is not usable')
  }
}

async function upscaleVersionCount(server, recordId) {
  let stack

  try {
    stack = await server.api(`/api/edits/${recordId}`)
  } catch (caught) {
    // No edit stack exists until the first version is applied.
    if (String(caught.message).includes('404')) {
      return 0
    }

    throw caught
  }

  return stack.versions.filter((version) => {
    return version.label.includes('Upscale')
  }).length
}

async function upscaleRecords(server, record) {
  const tools = await server.api('/api/tools')

  return tools.filter((tool) => {
    return tool.role === 'upscale' && tool.source?.recordId === record.id
  })
}

async function imageRecordsFor(server, prompt) {
  const result = await server.api(`/api/images?q=${encodeURIComponent(prompt)}`)

  return result.items.filter((record) => {
    return record.input.prompt === prompt
  })
}

async function deleteImages(server, prompt) {
  const records = await imageRecordsFor(server, prompt)

  for (const record of records) {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function doubleClickUpscaleCase(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e double upscale ${String(Date.now())}`)
  const versionsBefore = await upscaleVersionCount(server, record.id)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await chooseUpscale(driver)
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
        return button !== null && button.disabled === false
      })()`,
      WAIT_MS,
      'the enabled upscale run button',
    )

    // Two clicks in one task, before React can disable the button.
    await driver.evaluate(`(() => {
      const button = document.querySelector('[data-upscale-popover] [data-upscale-run]')
      if (button === null) return false
      button.click()
      button.click()
      return true
    })()`)

    await driver.waitFor(
      `!window.__e2e.exists('[data-upscale-popover]')`,
      WAIT_MS,
      'the popover to close on run',
    )

    // The run applies to a new image version, so count versions after it lands.
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await sleep(250)

      if ((await upscaleVersionCount(server, record.id)) > versionsBefore) {
        break
      }
    }

    // Let the second request, if any, land before counting.
    await sleep(1_000)

    const runs = (await upscaleVersionCount(server, record.id)) - versionsBefore

    if (runs !== 1) {
      throw new Error(`A double click created ${String(runs)} upscale runs`)
    }

    console.log('tools/double-submit: one upscale record for two clicks')
  } finally {
    const records = await upscaleRecords(server, record).catch(() => [])

    await Promise.all(
      records.map((tool) => {
        return server.api(`/api/tools/${tool.id}`, { method: 'DELETE' }).catch(() => null)
      }),
    )
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

async function doubleClickGenerateCase(context) {
  const { driver, server } = context
  const prompt = `e2e double generate ${String(Date.now())}`

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setPrompt(driver, prompt)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(GENERATE_BUTTON)})?.disabled === false`,
      WAIT_MS,
      'an enabled Generate button',
    )

    await driver.evaluate(`(() => {
      const button = document.querySelector(${JSON.stringify(GENERATE_BUTTON)})
      if (button === null) return false
      button.click()
      button.click()
      return true
    })()`)

    await sleep(1_500)

    const records = await imageRecordsFor(server, prompt)

    if (records.length !== 1) {
      throw new Error(`A double click created ${String(records.length)} image records`)
    }

    console.log('image/double-submit: one image record for two clicks')
  } finally {
    await deleteImages(server, prompt)
  }
}

async function repeatedEnterCase(context) {
  const { driver, server } = context
  const prompt = `e2e repeated enter ${String(Date.now())}`

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setPrompt(driver, prompt)
    await driver.waitFor(
      `document.querySelector(${JSON.stringify(GENERATE_BUTTON)})?.disabled === false`,
      WAIT_MS,
      'an enabled Generate button',
    )

    await driver.pressKey('Enter', 'Enter', SUBMIT_MODIFIERS)
    await driver.pressKey('Enter', 'Enter', SUBMIT_MODIFIERS)

    await sleep(1_500)

    const records = await imageRecordsFor(server, prompt)

    if (records.length !== 1) {
      throw new Error(`Repeated Enter created ${String(records.length)} image records`)
    }

    console.log('image/repeated-enter: one image record for two Enters')
  } finally {
    await deleteImages(server, prompt)
  }
}

async function doubleClickRegenerateCase(context) {
  const { driver, server } = context
  const prompt = `e2e double regen ${String(Date.now())}`
  const failed = await seedFailedImage(server, prompt)
  const sourcePrompt = failed.input.prompt
  const outputId = failed.outputs.find((output) => {
    return output.status === 'failed'
  })?.id

  if (outputId === undefined) {
    throw new Error('The seeded failed image has no failed output')
  }

  const before = await imageRecordsFor(server, sourcePrompt)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tileOf(outputId))})`,
      WAIT_MS,
      'the failed image tile',
    )

    const opened = await driver.evaluate(`(() => {
      const tile = document.querySelector(${JSON.stringify(tileOf(outputId))})
      if (tile === null) return false
      const button = tile.querySelector('[aria-label="Regenerate"]')
      if (button === null) return false
      button.click()
      return true
    })()`)

    if (!opened) {
      throw new Error('No Regenerate action on the failed tile')
    }

    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the regenerate confirm',
    )

    await driver.evaluate(`(() => {
      const dialog = document.querySelector('[role="dialog"]')
      if (dialog === null) return false
      const button = [...dialog.querySelectorAll('button')].find((node) => node.innerText.trim() === 'Regenerate')
      if (button === undefined) return false
      button.click()
      button.click()
      return true
    })()`)

    await sleep(1_500)

    const after = await imageRecordsFor(server, sourcePrompt)
    const created = after.length - before.length

    if (created !== 1) {
      throw new Error(`A double confirm created ${String(created)} image records`)
    }

    console.log('image/double-regenerate: one image record for two confirms')
  } finally {
    await deleteImages(server, sourcePrompt)
  }
}

export const globs = ['src/features/tools/**', 'src/features/image-generator/**']

export const doubleSubmitCases = [
  {
    name: 'tools/double-submit',
    run: doubleClickUpscaleCase,
  },
  {
    name: 'image/double-submit',
    run: doubleClickGenerateCase,
  },
  {
    name: 'image/repeated-enter',
    run: repeatedEnterCase,
  },
  {
    name: 'image/double-regenerate',
    run: doubleClickRegenerateCase,
  },
]
