import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  clickGenerate,
  fillMaskAreaText,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
  setView,
  waitPicker,
} from '../lib/dom.mjs'
import {
  applyMaskEditor,
  clickFirstGeneration,
  openMaskPicker,
  paintMaskStroke,
  selectLocalImageModel,
} from '../lib/mask.mjs'
import { readImagePage, seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

import { deleteRecord, openGuideMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const DIALOG = '[role="dialog"]'
const VERSIONS = '[data-edit-strip]'

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function seedImageWithVersion(server, prompt) {
  const record = await seedImage(server, prompt)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const versionId = randomUUID()
  const dir = path.join(server.storageRoot, 'edits', record.id)
  const stack = {
    recordId: record.id,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'original',
        file: `images/${output.file}`,
        width: output.width,
        height: output.height,
        hasAlpha: false,
        label: 'Original',
        createdAt: new Date().toISOString(),
        status: 'completed',
      },
    ],
  }

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), JSON.stringify(stack))
  await server.api(`/api/edits/${record.id}/cover`, {
    method: 'PATCH',
    body: JSON.stringify({ coverId: versionId }),
  })

  return { record, versionId }
}

async function readStack(server, recordId) {
  try {
    return await server.api(`/api/edits/${recordId}`)
  } catch (error) {
    if (error instanceof Error && error.message.includes('Edit stack not found')) {
      return null
    }

    throw error
  }
}

async function waitForNewMaskVersion(server, recordId, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const stack = await readStack(server, recordId)
    const version = (stack?.versions ?? []).find((entry) => {
      return entry.label === 'Mask edit' && entry.hidden !== true && !known.has(entry.id)
    })

    if (version !== undefined) {
      return version
    }

    await sleep(500)
  }

  throw new Error('No Mask edit version appeared on the source record')
}

async function waitRunSettled(server, generationId) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const run = await server.api(`/api/images/${generationId}`)
    const isActive = ['submitting', 'waiting', 'running', 'saving'].includes(run.status)

    if (!isActive) {
      return
    }

    await sleep(250)
  }

  throw new Error('The mask run did not finish')
}

async function currentCardCount(server) {
  const page = await readImagePage(server)

  return (page.items ?? []).length
}

async function openDetails(driver, recordId) {
  if (await driver.evaluate(`window.__e2e.exists('[role="dialog"] [data-details-panel]')`)) {
    await driver.click('[role="dialog"] [aria-label="Close"]')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"] [data-details-panel]')`,
      WAIT_MS,
      'the closed details viewer',
    )
  }

  const card = `[data-demo-record="${recordId}"]`
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(card)})`, WAIT_MS, 'the source card')
  await driver.mouseClick(card)
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [data-details-panel]')`,
    WAIT_MS,
    'the details viewer',
  )
}

async function openVersionRow(driver, versionId) {
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]')
      if (button === null) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    `the version row ${versionId}`,
  )
}

async function clickToolsMask(driver) {
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Tools') &&
      document.getAnimations().every((animation) => animation.playState !== 'running')`,
    WAIT_MS,
    'the Tools submenu',
  )
  const tagged = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Tools')
    if (item === undefined) return false
    item.dataset.e2eSubmenu = 'tools'
    return true
  })()`)

  if (!tagged) {
    throw new Error('The more menu has no Tools submenu')
  }

  await driver.hover('[data-e2e-submenu="tools"]')
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === 'Mask') &&
      document.getAnimations().every((animation) => animation.playState !== 'running')`,
    WAIT_MS,
    'the Mask menu item',
  )
  const taggedMask = await driver.evaluate(`(() => {
    const item = window.__e2e.all('[role="menuitem"]').find((node) => node.innerText.trim() === 'Mask')
    if (item === undefined) return false
    item.dataset.e2eSubmenuItem = 'mask'
    return true
  })()`)

  if (!taggedMask) {
    throw new Error('The more menu has no Mask item')
  }

  const nudge = await driver.evaluate(`(() => {
    const tools = document.querySelector('[data-e2e-submenu="tools"]')
    const mask = document.querySelector('[data-e2e-submenu-item="mask"]')
    if (tools === null || mask === null) return null
    const toolsRect = tools.getBoundingClientRect()
    const maskRect = mask.getBoundingClientRect()
    const isLeft = maskRect.left < toolsRect.left
    return {
      x: toolsRect.left + toolsRect.width / 2 + (isLeft ? -2 : 2),
      y: toolsRect.top + toolsRect.height / 2,
    }
  })()`)

  if (nudge === null) {
    throw new Error('The Tools submenu lost its Mask item')
  }

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: nudge.x, y: nudge.y })
  await driver.mouseClick('[data-e2e-submenu-item="mask"]')
}

async function clickMoreMask(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[role="dialog"] [aria-label="More actions"]') &&
      document.getAnimations().every((animation) => animation.playState !== 'running')`,
    WAIT_MS,
    'the More actions button',
  )
  await driver.mouseClick('[role="dialog"] [aria-label="More actions"]')
  await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the more menu')
  await clickToolsMask(driver)
  await driver.waitFor(
    `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the mask editor',
  )
}

async function confirmMaskReplace(driver) {
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Replace')`,
    WAIT_MS,
    'the replace mask confirm',
  )
  await driver.clickText('Replace')
  await driver.waitFor(
    `!window.__e2e.all('button').some((node) => node.innerText.trim() === 'Replace')`,
    WAIT_MS,
    'the closed replace mask confirm',
  )
}

async function closeEditor(driver) {
  if (!(await driver.evaluate(`window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`))) {
    return
  }

  await driver.clickText('Cancel')
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing') || !window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the discard dialog or a closed editor',
  )

  const isDiscardAsked = await driver.evaluate(
    `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Keep editing')`,
  )

  if (isDiscardAsked) {
    await driver.clickText('Discard')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the closed mask editor',
  )
}

async function layerCount(driver) {
  return driver.evaluate(`window.__e2e.all('[data-mask-layer-row]').length`)
}

async function waitForEditorReady(driver) {
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-editor] [data-mask-bar][data-mask-ready="true"]')`,
    WAIT_MS,
    'the ready mask editor',
  )
}

async function handleCount(driver) {
  return driver.evaluate(`window.__e2e.all(${JSON.stringify('[data-handle]')}).length`)
}

async function rectCount(driver) {
  return driver.evaluate(`window.__e2e.all('[data-mask-area-rect]').length`)
}

async function isEditorEmpty(driver) {
  return driver.evaluate(`window.__e2e.exists('[data-mask-hint]') &&
    window.__e2e.all('[data-mask-layer-ref]').length === 0 &&
    window.__e2e.all('[data-mask-area-rect]').length === 0`)
}

async function areaText(driver) {
  return driver.evaluate(
    `window.__e2e.all('[data-mask-area-text]').map((node) => node.getAttribute('title') ?? '').join(' ')`,
  )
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

/**
 * Runs one brush mask with custom area text and returns its Mask edit version.
 */
async function runMaskVersion(context, prompt, versionId) {
  const { driver, server } = context
  const known = new Set()

  await openGuideMaskOnGeneration(context, prompt)
  await paintMaskStroke(driver)
  await applyMaskEditor(driver)
  await fillMaskAreaText(driver, 'keep it natural')
  await clickGenerate(driver)

  const version = await waitForNewMaskVersion(server, versionId, known)

  if (version.generationId !== undefined) {
    await waitRunSettled(server, version.generationId)
  }

  return version
}

async function viewerVersionCase(context) {
  const { driver, server } = context
  const cardsBefore = await currentCardCount(server)
  const { record } = await seedImageWithVersion(server, `e2e stream viewer ${String(Date.now())}`)

  try {
    const maskVersion = await runMaskVersion(
      context,
      `e2e stream viewer ${String(Date.now())}`,
      record.id,
    )

    if ((await currentCardCount(server)) !== cardsBefore + 1) {
      throw new Error('The mask run did not keep one card')
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openDetails(driver, record.id)

    const stack = await readStack(server, record.id)
    const original = stack.versions.find((version) => {
      return version.parentId === null
    })

    // The original has no mask, so its editor starts empty.
    await openVersionRow(driver, original.id)
    await clickMoreMask(driver)
    await waitForEditorReady(driver)

    if (!(await isEditorEmpty(driver))) {
      throw new Error('The original version opened a mask from another version')
    }

    await closeEditor(driver)

    // The mask edit version opens its own areas.
    await openDetails(driver, record.id)
    await openVersionRow(driver, maskVersion.id)
    await clickMoreMask(driver)
    await confirmMaskReplace(driver)
    await waitForEditorReady(driver)

    if ((await layerCount(driver)) === 0) {
      throw new Error('The mask edit version opened empty')
    }

    await closeEditor(driver)
    console.log(`mask stream viewer ${String(context.width)}: V1 empty, V2 own`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function unlinkedHandlesCase(context) {
  const { driver, server } = context
  const ref = await seedImage(server, `e2e stream handles ref ${String(Date.now())}`)
  const { record } = await seedImageWithVersion(server, `e2e stream handles ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'unlinked area keeps only its mask')
    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length >= 2`,
      20_000,
      'the generation tiles',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the mask card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForEditorReady(driver)

    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 2`,
      15_000,
      'a ref tile',
    )
    await clickMaskTile(driver, 1)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the layer reference',
    )

    if ((await rectCount(driver)) !== 1 || (await handleCount(driver)) !== 8) {
      throw new Error('The linked area has no box and eight handles')
    }

    await removeLayerReference(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 0`,
      15_000,
      'the removed reference',
    )

    if ((await rectCount(driver)) !== 1) {
      throw new Error('Removing the reference removed the mask')
    }

    if ((await handleCount(driver)) !== 0) {
      throw new Error('The unlinked area kept its resize handles')
    }

    await clickMaskTile(driver, 1)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the re-added reference',
    )

    if ((await handleCount(driver)) !== 8) {
      throw new Error('The re-added reference did not bring the handles back')
    }

    await closeEditor(driver)
    console.log(`mask stream handles ${String(context.width)}: remove drops handles, add restores`)
  } finally {
    await deleteRecord(server, ref.id).catch(() => null)
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function editMaskFieldsCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(server, `e2e stream edit ${String(Date.now())}`)

  try {
    const maskVersion = await runMaskVersion(
      context,
      `e2e stream edit ${String(Date.now())}`,
      record.id,
    )
    const run = await server.api(`/api/images/${maskVersion.generationId}`)
    const runPrompt = run.input?.prompt ?? ''
    const runModel = run.preset?.title ?? run.presetSnapshot?.title ?? ''

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openDetails(driver, record.id)
    await openVersionRow(driver, maskVersion.id)
    await driver.waitFor(
      `(() => {
        const edit = document.querySelector('[role="dialog"] [data-edit-version="${maskVersion.id}"] [aria-label="Edit mask"]')
        return edit !== null && edit.disabled !== true
      })()`,
      WAIT_MS,
      'the Edit mask button',
    )
    await driver.click(
      `[role="dialog"] [data-edit-version="${maskVersion.id}"] [aria-label="Edit mask"]`,
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the mask card after Edit mask',
    )
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(`${DIALOG} ${VERSIONS}`)})`,
      WAIT_MS,
      'the details viewer to close',
    )

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForEditorReady(driver)

    if ((await layerCount(driver)) === 0) {
      throw new Error('Edit mask restored no areas')
    }

    if (!(await areaText(driver)).includes('keep it natural')) {
      throw new Error(`Edit mask dropped the area text: ${JSON.stringify(await areaText(driver))}`)
    }

    const chip = await driver.evaluate(
      `document.querySelector('[data-image-prompt-bar] [data-model-chip]')?.innerText ?? ''`,
    )

    if (!chip.includes(runModel)) {
      throw new Error(`Edit mask opened on ${chip}, wanted ${runModel}`)
    }

    if (!runPrompt.includes('keep it natural')) {
      throw new Error(`The run input lost the area text: ${JSON.stringify(runPrompt)}`)
    }

    await closeEditor(driver)
    console.log(`mask stream edit ${String(context.width)}: areas, text and model restored`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function detailsRunPromptCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(server, `e2e stream details ${String(Date.now())}`)

  try {
    const maskVersion = await runMaskVersion(
      context,
      `e2e stream details ${String(Date.now())}`,
      record.id,
    )

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openDetails(driver, record.id)

    // The original shows the record prompt.
    const stack = await readStack(server, record.id)
    const original = stack.versions.find((version) => {
      return version.parentId === null
    })
    await openVersionRow(driver, original.id)
    await driver.waitFor(
      `(() => {
        const prompt = document.querySelector('[role="dialog"] [data-details-prompt]')
        return (prompt?.textContent ?? '').includes('e2e stream details')
      })()`,
      WAIT_MS,
      'the record prompt on the original',
    )

    // The mask edit shows the run prompt, not the record prompt.
    await openVersionRow(driver, maskVersion.id)
    await driver.waitFor(
      `(() => {
        const prompt = document.querySelector('[role="dialog"] [data-details-prompt]')
        return (prompt?.textContent ?? '').includes('keep it natural')
      })()`,
      WAIT_MS,
      'the run prompt on the mask edit',
    )

    console.log(`mask stream details ${String(context.width)}: original record, mask edit run`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function secondRecordCase(context) {
  const { driver, server } = context
  // The picker lists newest first, so the record with the areas is seeded last.
  const older = await seedImageWithVersion(server, `e2e stream second older ${String(Date.now())}`)
  const newer = await seedImageWithVersion(server, `e2e stream second newer ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'no areas from the previous record')

    await openMaskPicker(driver)
    await waitPicker(driver)
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.all('button[aria-label^="Use "]').length >= 2`,
      20_000,
      'the generation tiles',
    )
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the newer mask card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForEditorReady(driver)
    await paintMaskStroke(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-row]').length === 1`,
      15_000,
      'the newer record area',
    )
    await closeEditor(driver)

    // The older record opens right after with no areas from the newer one.
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openDetails(driver, older.record.id)
    await clickMoreMask(driver)
    await confirmMaskReplace(driver)
    await waitForEditorReady(driver)

    if (!(await isEditorEmpty(driver))) {
      throw new Error('The second record inherited the first editor areas')
    }

    await closeEditor(driver)
    console.log(`mask stream second ${String(context.width)}: a fresh editor per record`)
  } finally {
    await deleteRecord(server, older.record.id).catch(() => null)
    await deleteRecord(server, newer.record.id).catch(() => null)
  }
}

async function clickMenuItem(driver, label) {
  await driver.waitFor(
    `window.__e2e.all('[role="menuitem"]').some((node) => node.innerText.trim() === ${JSON.stringify(label)})`,
    WAIT_MS,
    `the ${label} menu item`,
  )

  const tagged = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[role="menuitem"]')].find((node) => {
      return node.innerText.trim() === ${JSON.stringify(label)}
    })
    if (item === undefined) return false
    item.dataset.e2eMenuItem = 'true'
    return true
  })()`)

  if (!tagged) {
    throw new Error(`No ${label} menu item`)
  }

  await driver.mouseClick('[data-e2e-menu-item="true"]')
}

async function cardMenuCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(
    server,
    `e2e stream card menu ${String(Date.now())}`,
  )

  try {
    await runMaskVersion(context, `e2e stream card menu ${String(Date.now())}`, record.id)
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const card = `[data-demo-record="${record.id}"]`
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(card)})`, WAIT_MS, 'the card')
    await driver.mouseClick(`${card} [aria-label="More actions"]`)
    await driver.waitFor(`window.__e2e.exists('[role="menu"]')`, WAIT_MS, 'the card menu')
    await clickToolsMask(driver)
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForEditorReady(driver)

    if ((await layerCount(driver)) === 0) {
      throw new Error('The card menu opened an empty editor for the cover mask')
    }

    await closeEditor(driver)
    console.log(`mask stream card menu ${String(context.width)}: the cover mask opens`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function toolMenuCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(
    server,
    `e2e stream tool menu ${String(Date.now())}`,
  )

  try {
    await runMaskVersion(context, `e2e stream tool menu ${String(Date.now())}`, record.id)
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await openDetails(driver, record.id)
    await driver.waitFor(`window.__e2e.exists('[aria-label="Tools"]')`, WAIT_MS, 'the Tools pill')
    await driver.clickLabel('Tools')
    await driver.waitFor(`window.__e2e.exists('[data-tools-menu]')`, WAIT_MS, 'the Tools menu')
    await clickMenuItem(driver, 'Mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await waitForEditorReady(driver)

    if ((await layerCount(driver)) === 0) {
      throw new Error('Use mask from the tool menu opened empty')
    }

    await closeEditor(driver)
    console.log(`mask stream tool menu ${String(context.width)}: the mask tool opens the mask`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function clickLastGeneration(driver) {
  const clicked = await driver.evaluate(`(() => {
    const buttons = window.__e2e.all('button').filter((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Use ')
    })
    const button = buttons[buttons.length - 1]
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No generation tile in the picker')
  }
}

async function openMaskPickerAgain(driver) {
  await openMaskPicker(driver)
  await waitPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length >= 1`,
    20_000,
    'the generation tiles',
  )
}

async function reuseCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(server, `e2e stream reuse ${String(Date.now())}`)

  try {
    await runMaskVersion(context, `e2e stream reuse ${String(Date.now())}`, record.id)

    const stored = await server.api(`/api/images/${record.id}`)
    const docAreas = (stored.input?.maskDoc?.areas ?? []).filter((area) => {
      return area.maskFile !== null
    }).length

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const card = `[data-demo-record="${record.id}"]`
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(card)})`, WAIT_MS, 'the card')
    await driver.mouseClick(`${card} [aria-label="More actions"]`)
    await clickMenuItem(driver, 'Reuse prompt')
    await driver.waitFor(
      `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Replace')`,
      WAIT_MS,
      'the replace mask confirm',
    )
    await driver.clickText('Replace')
    await driver.waitFor(
      `window.__e2e.exists('[data-image-prompt-bar]')`,
      WAIT_MS,
      'the image prompt bar after reuse',
    )

    const hasMaskCard = await driver.evaluate(`window.__e2e.exists('[data-mask-reference-card]')`)

    if (!hasMaskCard) {
      if (docAreas !== 0) {
        throw new Error('Reuse dropped the record mask doc')
      }

      console.log(`mask stream reuse ${String(context.width)}: empty record, no mask card`)
      return
    }

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the reused mask editor',
    )
    await waitForEditorReady(driver)

    if ((await layerCount(driver)) !== docAreas) {
      throw new Error(
        `Reuse opened ${String(await layerCount(driver))} areas, wanted ${String(docAreas)}`,
      )
    }

    await closeEditor(driver)
    console.log(`mask stream reuse ${String(context.width)}: the record doc only`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function switchViewedCase(context) {
  const { driver, server } = context
  const { record } = await seedImageWithVersion(server, `e2e stream switch ${String(Date.now())}`)

  try {
    const maskVersion = await runMaskVersion(
      context,
      `e2e stream switch ${String(Date.now())}`,
      record.id,
    )
    const stack = await readStack(server, record.id)
    const original = stack.versions.find((version) => {
      return version.parentId === null
    })

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')

    // The original is viewed first and opens empty.
    await openDetails(driver, record.id)
    await openVersionRow(driver, original.id)
    await clickMoreMask(driver)
    await waitForEditorReady(driver)

    if (!(await isEditorEmpty(driver))) {
      throw new Error('The original opened a mask from the mask edit version')
    }

    await closeEditor(driver)

    // Switching the viewed version to the mask edit loads its own doc.
    await openDetails(driver, record.id)
    await openVersionRow(driver, maskVersion.id)
    await clickMoreMask(driver)
    await confirmMaskReplace(driver)
    await waitForEditorReady(driver)

    if (await isEditorEmpty(driver)) {
      throw new Error('Switching to the mask edit version opened empty')
    }

    await closeEditor(driver)
    console.log(`mask stream switch ${String(context.width)}: the new viewed version doc`)
  } finally {
    await deleteRecord(server, record.id).catch(() => null)
  }
}

async function replaceSourceCase(context) {
  const { driver, server } = context
  // The replacement source is seeded first so the first tile is the one that
  // carries the applied draft.
  const older = await seedImageWithVersion(server, `e2e stream replace older ${String(Date.now())}`)
  const newer = await seedImageWithVersion(server, `e2e stream replace newer ${String(Date.now())}`)

  try {
    await openApp(context)
    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await gotoTab(driver, 'Image')
    await selectLocalImageModel(driver)
    await setPrompt(driver, 'replace the mask source')

    await openMaskPickerAgain(driver)
    await clickFirstGeneration(driver)
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the newer mask card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the editor',
    )
    await paintMaskStroke(driver)
    await driver.waitFor(
      `window.__e2e.all('[data-mask-layer-row]').length === 1`,
      15_000,
      'the newer draft area',
    )
    await applyMaskEditor(driver)

    // Replace the source with the older record through the mask picker.
    await openMaskPickerAgain(driver)
    await clickLastGeneration(driver)
    await driver.waitFor(
      `window.__e2e.all('button').some((node) => node.innerText.trim() === 'Replace')`,
      WAIT_MS,
      'the replace confirm',
    )
    await driver.clickText('Replace')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      WAIT_MS,
      'the replaced mask card',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the replaced editor',
    )
    await waitForEditorReady(driver)

    if (!(await isEditorEmpty(driver))) {
      throw new Error('Replacing the source kept the previous source areas')
    }

    await closeEditor(driver)
    console.log(`mask stream replace ${String(context.width)}: the new source doc only`)
  } finally {
    await deleteRecord(server, older.record.id).catch(() => null)
    await deleteRecord(server, newer.record.id).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/mask/**',
  'src/features/image-generator/**',
  'src/features/history/**',
]

export const maskStreamCases = [
  {
    name: 'mask-stream/viewer-version-mask',
    run: viewerVersionCase,
  },
  {
    name: 'mask-stream/unlinked-area-handles',
    run: unlinkedHandlesCase,
  },
  {
    name: 'mask-stream/edit-mask-fields',
    run: editMaskFieldsCase,
  },
  {
    name: 'mask-stream/details-run-prompt',
    run: detailsRunPromptCase,
  },
  {
    name: 'mask-stream/second-record-editor',
    run: secondRecordCase,
  },
  {
    name: 'mask-stream/card-menu-open',
    run: cardMenuCase,
  },
  {
    name: 'mask-stream/tool-menu-open',
    run: toolMenuCase,
  },
  {
    name: 'mask-stream/reuse-mask-doc',
    run: reuseCase,
  },
  {
    name: 'mask-stream/switch-viewed-version',
    run: switchViewedCase,
  },
  {
    name: 'mask-stream/replace-mask-source',
    run: replaceSourceCase,
  },
]
