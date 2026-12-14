import {
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  paintMaskStroke,
  selectLocalImageModel,
} from '../lib/mask.mjs'
import { readImagePage, seedCoverVersion, seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const EDITOR = '[data-mask-editor]'

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function clickMaskTile(driver, index) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[data-mask-picker] [data-picker-tile] button[aria-pressed]')[${String(index)}]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error(`No mask picker tile at index ${String(index)}`)
  }
}

async function refThumbCount(driver) {
  return driver.evaluate(`window.__e2e.all('[data-mask-layer-ref]').length`)
}

async function rectCount(driver) {
  return driver.evaluate(`window.__e2e.all('[data-mask-area-rect]').length`)
}

async function removeLayerReference(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[aria-label^="Remove reference from layer"]')[0]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No remove-reference control on the layer')
  }
}

async function addLayer(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return (node.innerText ?? '').trim() === '+ Layer'
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No + Layer button')
  }
}

async function selectLastLayer(driver) {
  const selected = await driver.evaluate(`(() => {
    const rows = window.__e2e.all('[data-mask-layer-row]')
    const row = rows[rows.length - 1]
    if (row === undefined) return false
    row.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No mask layer row to select')
  }
}

async function openMaskCardEditor(driver) {
  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(EDITOR)})`, WAIT_MS, 'the mask editor')
}

async function waitForMaskRunWithoutRefs(server, sourceId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const page = await readImagePage(server)
    const run = (page.items ?? []).find((record) => {
      return record.attachedTo?.recordId === sourceId
    })

    if (run !== undefined) {
      const full = await server.api(`/api/images/${run.id}`)

      return full
    }

    await sleep(250)
  }

  throw new Error('No mask run appeared for the source')
}

async function setAreaText(driver, number, text) {
  await driver.mouseClick(`[aria-label="Edit text for area ${String(number)}"]`)
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Text for area ${String(number)}"]')`,
    WAIT_MS,
    `the area ${String(number)} text field`,
  )
  const changed = await driver.evaluate(`(() => {
    const field = document.querySelector('[aria-label="Text for area ${String(number)}"]')
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    if (field === null || setter === undefined) return false
    setter.call(field, ${JSON.stringify(text)})
    field.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })()`)

  if (!changed) {
    throw new Error('Could not set the area text')
  }

  await driver.pressKey('Escape', 'Escape')
}

async function unlinkMaskRefCase(context) {
  const { driver, server } = context
  const first = await seedImage(server, 'e2e unlink first ref')
  const second = await seedImage(server, 'e2e unlink second ref')
  const record = await seedImage(server, 'e2e unlink primary')
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded primary image has no saved output')
  }

  await seedCoverVersion(server, record, output)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'unlink a reference and keep the area text')

    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length >= 3`,
      20_000,
      'three generation tiles for the mask primary',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask reference card',
    )
    await openMaskCardEditor(driver)

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 3`,
      15_000,
      'two ref tiles beside the primary',
    )
    await clickMaskTile(driver, 1)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the first layer reference',
    )
    await clickMaskTile(driver, 2)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 2`,
      15_000,
      'the second layer reference',
    )

    await setAreaText(driver, 2, 'blend in image 3 naturally, convert to snowman')
    await clickMaskTile(driver, 2)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the unlinked reference',
    )

    await applyMaskEditor(driver)
    await driver.waitForIdle()

    const prompt = await driver.evaluate(`window.__e2e.promptText('[aria-label="Prompt"]')`)

    if (prompt.includes('image 3')) {
      throw new Error(`The prompt kept the removed image token: ${JSON.stringify(prompt)}`)
    }

    if (!prompt.includes(': convert to snowman')) {
      throw new Error(`The prompt lost the custom words: ${JSON.stringify(prompt)}`)
    }

    await openMaskCardEditor(driver)
    await driver.mouseClick('[aria-label="Edit text for area 2"]')
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Text for area 2"]')`,
      WAIT_MS,
      'the reopened area 2 text field',
    )
    const popoverValue = await driver.evaluate(
      `document.querySelector('[aria-label="Text for area 2"]')?.value ?? ''`,
    )

    if (popoverValue !== 'convert to snowman') {
      throw new Error(`The popover shows ${JSON.stringify(popoverValue)}`)
    }

    if (!prompt.includes(`: ${popoverValue}`)) {
      throw new Error(`The popover and prompt line differ: ${JSON.stringify(prompt)}`)
    }

    await driver.pressKey('Escape', 'Escape')
    await driver.clickText('Cancel')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(EDITOR)})`,
      WAIT_MS,
      'the closed mask editor',
    )

    console.log(`mask ref remove ${String(context.width)}: the unlinked area kept its words`)
  } finally {
    for (const seeded of [record, second, first]) {
      await server.api(`/api/images/${seeded.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

async function maskRefRemoveCase(context) {
  const { driver, server } = context
  const refRecord = await seedImage(server, 'e2e remove ref image')
  const record = await seedImage(server, 'e2e remove ref primary')
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded primary image has no saved output')
  }

  // The picker lists the newest generation first, so the source is seeded last.
  // The cover makes the mask run attach to it instead of becoming its own card.
  await seedCoverVersion(server, record, output)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'remove a reference and keep the mask')

    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length >= 2`,
      20_000,
      'two generation tiles for the mask primary',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask reference card',
    )
    await openMaskCardEditor(driver)

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 2`,
      15_000,
      'a ref tile beside the primary',
    )
    await clickMaskTile(driver, 1)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the layer reference thumbnail',
    )

    if ((await rectCount(driver)) !== 1) {
      throw new Error('The reference layer has no box')
    }

    await removeLayerReference(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 0`,
      15_000,
      'the removed reference thumbnail',
    )

    if ((await rectCount(driver)) !== 1) {
      throw new Error('Removing the reference removed the mask')
    }

    await addLayer(driver)
    await selectLastLayer(driver)
    await paintMaskStroke(driver)
    await applyMaskEditor(driver)

    await openMaskCardEditor(driver)

    if ((await refThumbCount(driver)) !== 0) {
      throw new Error('The removed reference came back after Apply')
    }

    await applyMaskEditor(driver)
    await openMaskCardEditor(driver)

    if ((await refThumbCount(driver)) !== 0) {
      throw new Error('The removed reference came back after the second Apply')
    }

    await applyMaskEditor(driver)
    await fillMaskAreaText(driver, 'make it natural')
    await clickGenerate(driver)

    const run = await waitForMaskRunWithoutRefs(server, record.id)

    if ((run.input?.maskRefIds ?? []).length > 0) {
      throw new Error(`The run still sends refs: ${JSON.stringify(run.input?.maskRefIds)}`)
    }

    const areas = run.input?.maskDoc?.areas ?? []

    if (areas.some((area) => area.refId !== null)) {
      throw new Error(`An area kept its ref: ${JSON.stringify(areas)}`)
    }

    if (areas.length !== 2) {
      throw new Error(`The run has ${String(areas.length)} areas, wanted 2`)
    }

    console.log(`mask ref remove ${String(context.width)}: the round trip kept the mask only`)
  } finally {
    for (const seeded of [record, refRecord]) {
      await server.api(`/api/images/${seeded.id}`, { method: 'DELETE' }).catch(() => null)
    }
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/mask/**',
  'src/features/image-generator/**',
  'src/features/shared/mask-refs-store.ts',
]

export const maskRefRemoveCases = [
  {
    name: 'mask-refs/remove-reference',
    run: maskRefRemoveCase,
  },
  {
    name: 'mask-refs/unlink-area-text',
    run: unlinkMaskRefCase,
  },
]
