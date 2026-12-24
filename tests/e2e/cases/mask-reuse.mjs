import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import {
  clickGenerate,
  confirmDialog,
  gotoTab,
  openApp,
  pickerTab,
  replacePrompt,
  resetLocal,
  setView,
} from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'
import { readImagePage, seedImage } from '../lib/server.mjs'

import { closeMaskEditor, deleteRecord, openMaskOnGeneration, realDragTo } from './mask-mode.mjs'

const WAIT_MS = 30_000
const MASK_EDITOR = '[data-mask-editor]'
const SET_AREA_ATTEMPTS = 4
const SET_AREA_SETTLE_MS = 400
const TEXTURED_FIXTURE = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'engines',
  'gray.jpg',
)

async function visibleCardCount(server) {
  const page = await readImagePage(server)

  // Attached mask runs feed a source version and never become History cards.
  return (page.items ?? []).filter((item) => {
    return item.attachedTo === undefined
  }).length
}

function isMissingStack(error) {
  return error instanceof Error && error.message.includes('Edit stack not found')
}

/**
 * One record's stack, or null while the record still has no edits.
 * The source record only gets a stack when the first mask version lands.
 */
async function readStack(server, recordId) {
  try {
    return await server.api(`/api/edits/${recordId}`)
  } catch (error) {
    if (isMissingStack(error)) {
      return null
    }

    throw error
  }
}

async function maskVersionsOf(server, recordId) {
  const stack = await readStack(server, recordId)

  return (stack?.versions ?? []).filter((version) => {
    return version.label === 'Mask edit' && version.hidden !== true
  })
}

/**
 * New Mask edit version on the source record. The seeded record already owns
 * the stack, so the poll never reads the attached generation record.
 */
async function waitForNewMaskVersion(server, recordId, known) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    const version = (await maskVersionsOf(server, recordId)).find((entry) => {
      return !known.has(entry.id)
    })

    if (version !== undefined) {
      return version
    }

    await sleep(500)
  }

  throw new Error('No Mask edit version appeared on the source record')
}

async function readVisiblePrompt(driver) {
  return driver.evaluate(`(() => {
    const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return element?.innerText ?? ''
  })()`)
}

async function promptContains(driver, text) {
  return (await readVisiblePrompt(driver)).includes(text)
}

/**
 * Waits for the applied mask prompt. The store patch lands with the files.
 */
async function waitForAreaLine(driver) {
  await driver.waitFor(
    `(() => {
      const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
      const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
      return /Area \\d+ \\(/.test(element?.innerText ?? '')
    })()`,
    WAIT_MS,
    'the mask area line',
  )
}

/**
 * Replaces the body of the first area line, so the record keeps custom text.
 * The applied mask refresh can land after the first edit, so re-read and re-apply
 * until the custom body sticks.
 */
async function setAreaPromptText(driver, text) {
  await waitForAreaLine(driver)

  for (let attempt = 1; attempt <= SET_AREA_ATTEMPTS; attempt += 1) {
    const current = await readVisiblePrompt(driver)

    if (current.includes(`: ${text}`)) {
      return
    }

    const next = current.replace(/(Area \d+ \([^)]*\): )[^\n]*/, `$1${text}`)

    if (next === current) {
      await sleep(SET_AREA_SETTLE_MS)
      continue
    }

    try {
      await replacePrompt(driver, next)
    } catch (error) {
      if (attempt >= SET_AREA_ATTEMPTS) {
        throw error
      }

      await sleep(SET_AREA_SETTLE_MS)
      continue
    }

    if ((await readVisiblePrompt(driver)).includes(`: ${text}`)) {
      return
    }

    await sleep(SET_AREA_SETTLE_MS)
  }

  throw new Error(
    `The mask area text never stuck: ${JSON.stringify(await readVisiblePrompt(driver))}`,
  )
}

/**
 * A source record with one Original version, so the mask picker hands out a
 * version id and the mask result attaches instead of making a new card.
 */
async function seedImageWithVersion(server, prompt, extra) {
  const versionId = randomUUID()
  let seededExtra = extra

  if (!isNil(extra?.maskDoc)) {
    seededExtra = { ...extra, maskDoc: { ...extra.maskDoc, primaryVersionId: versionId } }
  }

  const record = await seedImage(server, prompt, seededExtra)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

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

  return record
}

/**
 * Opens one version row by clicking inside the poll, so a re-render between
 * the wait and the click cannot lose the button.
 */
async function openVersionRow(driver, versionId) {
  try {
    await driver.waitFor(
      `(() => {
        const button = document.querySelector('[role="dialog"] [data-edit-version="${versionId}"] [data-version-open]')
        if (button === null) return false
        button.click()
        return true
      })()`,
      WAIT_MS,
      'the mask version row',
    )
  } catch (error) {
    const rows = await driver.evaluate(
      `window.__e2e.all('[role="dialog"] [data-edit-version]').map((node) => node.getAttribute('data-edit-version'))`,
    )

    throw new Error(`No version row ${versionId}; the viewer has ${JSON.stringify(rows)}`, {
      cause: error,
    })
  }
}

/**
 * Waits for the version's mask settings to load, so its edit button is usable.
 * The button stays disabled until the generation fetch resolves.
 */
async function waitForEditSlotEnabled(driver, versionId) {
  const selector = `[role="dialog"] [data-edit-version="${versionId}"] [data-edit-slot]`

  await driver.waitFor(
    `(() => {
      const edit = document.querySelector(${JSON.stringify(selector)})
      return edit !== null && edit.disabled !== true
    })()`,
    WAIT_MS,
    `the edit button of ${versionId}`,
  )
}

async function dialogText(driver) {
  return driver.evaluate(`document.body.innerText`)
}

/**
 * Clicks Reuse inside the open viewer dialog, never a failed card behind it.
 */
async function clickViewerReuse(driver) {
  await driver.waitFor(
    `(() => {
      const dialog = document.querySelector('[role="dialog"]')
      if (dialog === null) return false
      const button = [...dialog.querySelectorAll('button')].find((node) => {
        return node.getClientRects().length > 0 && node.innerText.trim() === 'Reuse'
      })
      if (button === undefined) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    'the viewer Reuse button',
  )
}

async function maskReuseCase(context) {
  const { driver, server } = context
  const record = await seedImageWithVersion(server, 'e2e mask reuse')

  try {
    await openMaskOnGeneration(context, 'reuse the masked layers')
    await pickerTab(driver, 'Generations')
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-picker] [data-picker-tile] button[aria-pressed]')`,
      15_000,
      'a picker tile for the layer ref',
    )

    await driver.click('[data-mask-picker] [data-picker-tile] button[aria-pressed]')
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      15_000,
      'the layer reference',
    )

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    // The prompt bar stores the applied masks after the editor closes, once the
    // mask files POST returns. Edit the area line only after that refresh lands.
    await driver.waitForIdle()

    await setAreaPromptText(driver, 'keep the face')

    const cardsBefore = await visibleCardCount(server)
    await clickGenerate(driver)
    const firstVersion = await waitForNewMaskVersion(server, record.id, new Set())

    console.log(
      `# mask reuse source ${record.id} version ${firstVersion.id} generation ${firstVersion.generationId}`,
    )
    const generation = await server.api(`/api/images/${firstVersion.generationId}`)
    const modelTitle = generation.presetSnapshot?.title ?? generation.preset.title

    if ((await visibleCardCount(server)) !== cardsBefore) {
      throw new Error('A mask run created a new History card')
    }

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const tile = `[data-demo-record="${record.id}"]`
    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the source image tile',
    )
    await driver.click(tile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await openVersionRow(driver, firstVersion.id)
    await waitForEditSlotEnabled(driver, firstVersion.id)

    const rowGeometry = await driver.evaluate(`(() => {
      const row = document.querySelector('[role="dialog"] [data-edit-version="${firstVersion.id}"]')
      const edit = row?.querySelector('[data-edit-slot]')
      const last = row?.lastElementChild
      return {
        hasEdit: edit !== null,
        editDisabled: edit?.disabled === true,
        coverIsLast: last?.getAttribute('aria-label')?.startsWith('Set ') === true,
        height: Math.round(row?.getBoundingClientRect().height ?? 0),
      }
    })()`)

    if (!rowGeometry.hasEdit || rowGeometry.editDisabled) {
      throw new Error(`The mask version has no usable edit button: ${JSON.stringify(rowGeometry)}`)
    }

    if (!rowGeometry.coverIsLast || rowGeometry.height > 40) {
      throw new Error(`The mask version row geometry is wrong: ${JSON.stringify(rowGeometry)}`)
    }

    await driver.click(
      `[role="dialog"] [data-edit-version="${firstVersion.id}"] [aria-label="Edit mask"]`,
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the mask card after edit',
    )
    // Edit closes the viewer, so only the close wait remains.
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the image viewer to close',
    )

    if (!(await promptContains(driver, 'keep the face'))) {
      throw new Error('Edit mask dropped the area prompt text')
    }

    const chip = await driver.evaluate(
      `document.querySelector('[data-image-prompt-bar] [data-model-chip]')?.innerText ?? ''`,
    )

    if (!chip.includes(modelTitle)) {
      throw new Error(`Edit mask opened on ${chip}, wanted ${modelTitle}`)
    }

    const linkedRefs = await driver.evaluate(
      `window.__e2e.all('[data-mask-linked-refs] img').length`,
    )

    if (linkedRefs !== 1) {
      throw new Error(`Edit mask restored ${String(linkedRefs)} area refs, wanted 1`)
    }

    const cardsAfterEdit = await visibleCardCount(server)
    const knownMasks = new Set(
      (await maskVersionsOf(server, record.id)).map((version) => {
        return version.id
      }),
    )

    await clickGenerate(driver)
    const secondMask = await waitForNewMaskVersion(server, record.id, knownMasks)

    if ((await visibleCardCount(server)) !== cardsAfterEdit) {
      throw new Error('Generating again created a new History card')
    }

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after edit',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 1 && window.__e2e.all('[data-mask-layer-ref]').length === 1`,
      WAIT_MS,
      'the edited layer and its ref',
    )

    const layerCount = await driver.evaluate(`window.__e2e.all('[data-mask-layer-row]').length`)

    if (layerCount !== 1) {
      throw new Error(`Edit mask restored ${String(layerCount)} mask layers, wanted 1`)
    }

    await closeMaskEditor(driver)

    // A reload drops the cached first stack, so the second mask version is
    // selectable in the source record's viewer.
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the source image tile after reload',
    )
    await driver.click(tile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await openVersionRow(driver, secondMask.id)
    await clickViewerReuse(driver)
    await driver.waitFor(
      `window.__e2e.exists('[role="dialog"]') && document.body.innerText.includes('Replace your mask edit?')`,
      WAIT_MS,
      'the reuse mask confirm title',
    )

    if (
      !(await dialogText(driver)).includes(
        'Reuse replaces the prompt bar, including the mask and its areas.',
      )
    ) {
      throw new Error('The reuse confirm lost its message')
    }

    await confirmDialog(driver, 'Replace your mask edit?', 'Replace')
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the image viewer to close after reuse',
    )

    const maskCard = await driver.evaluate(`window.__e2e.exists('[data-mask-reference-card]')`)

    if (maskCard) {
      throw new Error('Reuse on a mask version restored mask mode')
    }

    // The editor paints the store prompt in a later frame.
    await driver.waitFor(
      `(() => {
        const nodes = Array.from(document.querySelectorAll('[aria-label="Prompt"]'))
        const element = nodes.find((node) => node.getClientRects().length > 0)
        return element !== undefined && !element.innerText.includes('keep the face')
      })()`,
      WAIT_MS,
      'the reused prompt to replace the mask prompt',
    )

    if (!(await promptContains(driver, 'e2e mask reuse'))) {
      throw new Error('Reuse on a mask version did not load the record prompt')
    }

    console.log(
      `mask reuse ${String(context.width)}: edit reopened the mask, reuse stayed record only`,
    )
  } finally {
    await deleteRecord(server, record.id)
  }
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function clickMaskTile(driver, index) {
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[data-mask-picker] [data-picker-tile] button[aria-pressed]')[${String(index)}]
      if (button === undefined) return false
      button.click()
      return true
    })()`,
    WAIT_MS,
    `the mask picker tile at index ${String(index)}`,
  )
}

async function addTwoAreaRefs(driver) {
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('[data-mask-picker] [data-picker-tile]').length >= 4`,
    15_000,
    'four mask picker tiles',
  )

  await clickMaskTile(driver, 2)
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 1`,
    15_000,
    'the first area ref',
  )

  await realDragTo(
    driver,
    '[data-mask-picker] [data-picker-tile]',
    '[data-mask-image-box]',
    0.66,
    0.66,
    { sourceIndex: 3 },
  )
  await driver.waitFor(
    `window.__e2e.all('[data-mask-area-rect]').length === 2`,
    15_000,
    'the second area ref',
  )
}

async function waitForRefMaskVersion(server, recordIds) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    for (const recordId of recordIds) {
      const stack = await readStack(server, recordId)

      if (stack === null) {
        continue
      }

      const versions = (stack.versions ?? []).filter((version) => {
        return version.label === 'Mask edit' && version.hidden !== true
      })

      for (const version of versions) {
        const generation = await server.api(`/api/images/${version.generationId}`)
        const refs = (generation.input?.maskDoc?.areas ?? []).filter((area) => {
          return area.refId !== null && area.refId !== undefined
        })

        if (refs.length === 2) {
          return { recordId, version, generation }
        }
      }
    }

    await sleep(500)
  }

  throw new Error('No mask version with two area ref boxes')
}

async function readRefBoxes(driver) {
  const measured = await driver.evaluate(`(() => {
    const image = document.querySelector('[data-mask-image-box]')
    if (image === null) return null
    const frame = image.getBoundingClientRect()
    return {
      frameWidth: frame.width,
      frameHeight: frame.height,
      boxes: window.__e2e.all('[data-mask-area-rect]').map((node) => {
        const r = node.getBoundingClientRect()
        return {
          x: (r.left - frame.left) / frame.width,
          y: (r.top - frame.top) / frame.height,
          w: r.width / frame.width,
          h: r.height / frame.height,
          widthPx: r.width,
          handles: node.querySelectorAll('[data-handle]').length,
        }
      }),
    }
  })()`)

  if (measured === null) {
    throw new Error('The mask stage is missing')
  }

  return measured
}

function assertRefBoxes(measured, docRects) {
  if (measured.boxes.length !== docRects.length) {
    throw new Error(
      `The editor shows ${String(measured.boxes.length)} boxes, wanted ${String(docRects.length)}`,
    )
  }

  const toleranceX = 1 / measured.frameWidth
  const toleranceY = 1 / measured.frameHeight

  for (const [index, box] of measured.boxes.entries()) {
    const rect = docRects[index]

    if (box.handles !== 8) {
      throw new Error(`Box ${String(index + 1)} shows ${String(box.handles)} handles, wanted 8`)
    }

    if (rect === null) {
      throw new Error(`The stored area ${String(index + 1)} has no placement`)
    }

    const isOff =
      Math.abs(box.x - rect.x) > toleranceX ||
      Math.abs(box.y - rect.y) > toleranceY ||
      Math.abs(box.w - rect.w) > toleranceX ||
      Math.abs(box.h - rect.h) > toleranceY

    if (isOff) {
      throw new Error(
        `Box ${String(index + 1)} sits at ${JSON.stringify(box)}, not ${JSON.stringify(rect)}`,
      )
    }
  }
}

async function growLastBox(driver) {
  const beforeWidth = await driver.evaluate(`(() => {
    const boxes = window.__e2e.all('[data-mask-area-rect]')
    const box = boxes[boxes.length - 1]
    return box?.getBoundingClientRect().width ?? 0
  })()`)

  const point = await driver.evaluate(`(() => {
    const boxes = window.__e2e.all('[data-mask-area-rect]')
    const box = boxes[boxes.length - 1]
    const handle = box?.querySelector('[data-handle="se"]')
    if (box === undefined || handle === null || handle === undefined) return null
    const r = handle.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`)

  if (point === null) {
    throw new Error('No resize handle on the last box')
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: point.x,
    y: point.y,
  })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: point.x,
    y: point.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 8; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: point.x + step * 10,
      y: point.y + step * 8,
      button: 'left',
      buttons: 1,
    })
    await sleep(16)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: point.x + 80,
    y: point.y + 64,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await driver.waitFor(
    `(() => {
      const boxes = window.__e2e.all('[data-mask-area-rect]')
      const box = boxes[boxes.length - 1]
      return box !== undefined && box.getBoundingClientRect().width > ${String(beforeWidth + 30)}
    })()`,
    5_000,
    'the resized layer box to grow',
  )

  return beforeWidth
}

async function maskRefBoxCase(context) {
  const { driver, server, width, height } = context
  const seeded = []
  let masked = null

  for (let index = 0; index < 4; index += 1) {
    seeded.push(await seedImageWithVersion(server, `e2e mask ref boxes ${String(index)}`))
  }

  try {
    await openMaskOnGeneration(context, 'restore two ref boxes')
    await addTwoAreaRefs(driver)

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    await clickGenerate(driver)
    const found = await waitForRefMaskVersion(
      server,
      seeded.map((entry) => {
        return entry.id
      }),
    )
    masked = found.generation

    const docRects = masked.input.maskDoc.areas.map((area) => {
      return area.rect
    })

    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    const sourceTile = `[data-demo-record="${found.recordId}"]`
    await driver.waitFor(
      `(() => { const node = document.querySelector(${JSON.stringify(sourceTile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
      WAIT_MS,
      'the source image tile',
    )
    await driver.click(sourceTile)
    await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
    await openVersionRow(driver, found.version.id)
    await waitForEditSlotEnabled(driver, found.version.id)
    await driver.click(
      `[role="dialog"] [data-edit-version="${found.version.id}"] [aria-label="Edit mask"]`,
    )
    await driver.waitFor(
      `!window.__e2e.exists('[role="dialog"]')`,
      WAIT_MS,
      'the image viewer to close after edit',
    )
    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after reuse',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2`,
      WAIT_MS,
      'the two reused ref boxes',
    )

    const measured = await readRefBoxes(driver)
    assertRefBoxes(measured, docRects)

    await driver.setViewport(width, height, 2)
    await driver.waitFor(`window.devicePixelRatio === 2`, 10_000, 'the DPR 2 viewport')
    const shot = await driver.captureScreenshot(`mask-ref-boxes-${String(width)}`)
    console.log(`# screenshot ${shot}`)
    await driver.setViewport(width, height)

    const firstWidth = measured.boxes[measured.boxes.length - 1].widthPx
    await growLastBox(driver)

    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after the resize',
    )

    // The prompt bar stores the applied masks after the editor closes, once the
    // mask files POST returns. Reopen only after that save has landed.
    await driver.waitForIdle()

    await driver.clickLabel('Open mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor after the resize',
    )
    await driver.waitFor(
      `window.__e2e.all('[data-mask-area-rect]').length === 2`,
      WAIT_MS,
      'the resized ref boxes',
    )

    const resized = await readRefBoxes(driver)
    const lastAfter = resized.boxes[resized.boxes.length - 1]

    if (lastAfter.widthPx <= firstWidth + 30) {
      throw new Error(
        `The resized box did not keep its size: ${String(firstWidth)} to ${String(lastAfter.widthPx)}`,
      )
    }

    await closeMaskEditor(driver)
    console.log(`mask ref boxes ${String(width)}: 2 refs restored as boxes, resize kept`)
  } finally {
    for (const record of seeded) {
      await deleteRecord(server, record.id)
    }
  }
}

async function reuseCardAndWait(context, recordId, prompt) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setView(driver, 'Grid')
  const tile = `[data-demo-record="${recordId}"]`

  await driver.waitFor(
    `(() => { const node = document.querySelector(${JSON.stringify(tile)}); return node !== null && node.getAttribute('aria-disabled') !== 'true' })()`,
    WAIT_MS,
    'the card to reuse',
  )
  await driver.click(tile)
  await driver.waitFor(`window.__e2e.exists('[role="dialog"]')`, WAIT_MS, 'the image viewer')
  await clickViewerReuse(driver)

  await driver.waitFor(
    `document.body.innerText.includes(${JSON.stringify(prompt)})`,
    WAIT_MS,
    'the reused prompt in the bar',
  )
}

/**
 * Reuse on a plain record with an empty bar asks nothing, and reuse on a
 * legacy mask record restores its own mask without a confirm.
 */
async function maskReuseRecordCase(context) {
  const { driver, server } = context
  const plain = await seedImageWithVersion(server, 'e2e reuse plain record')
  const layerOne = await seedImageWithVersion(server, 'e2e reuse layer one')
  const layerTwo = await seedImageWithVersion(server, 'e2e reuse layer two')
  let maskSource = null
  let masked = null

  try {
    await reuseCardAndWait(context, plain.id, 'e2e reuse plain record')

    if (await driver.evaluate(`document.body.innerText.includes('Replace your mask edit?')`)) {
      throw new Error('Reuse on a plain record with an empty bar asked to replace a mask')
    }

    const maskSourceRecord = await seedImageWithVersion(server, 'e2e reuse mask source')
    maskSource = maskSourceRecord
    await openMaskOnGeneration(context, 'e2e reuse mask source')
    await addTwoAreaRefs(driver)
    await driver.clickText('Apply')
    await driver.waitFor(
      `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
      WAIT_MS,
      'the mask editor to close after apply',
    )

    // The applied masks reach the store only after the mask files POST returns.
    await waitForAreaLine(driver)
    await clickGenerate(driver)

    const version = await waitForNewMaskVersion(server, maskSource.id, new Set())
    const generation = await server.api(`/api/images/${version.generationId}`)
    const input = generation.input

    masked = await seedImageWithVersion(server, 'e2e reuse mask record', {
      presetId: input.presetId,
      count: input.count,
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      quality: input.quality,
      background: input.background,
      references: input.references,
      seed: input.seed,
      maskPrimaryImageId: input.maskPrimaryImageId,
      maskDoc: input.maskDoc,
      masks: input.masks,
      maskMode: input.maskMode,
    })

    await resetLocal(driver, [STORAGE_KEYS.imageDraft])
    await reuseCardAndWait(context, masked.id, 'e2e reuse mask record')

    if (await driver.evaluate(`document.body.innerText.includes('Replace your mask edit?')`)) {
      throw new Error('Reuse on a mask record asked to replace a mask')
    }

    await driver.waitFor(
      `window.__e2e.exists('[data-mask-reference-card]')`,
      15_000,
      'the reused mask',
    )

    const cardsBefore = await visibleCardCount(server)

    await clickGenerate(driver)
    const reusedVersion = await waitForNewMaskVersion(server, masked.id, new Set())
    const reusedGeneration = await server.api(`/api/images/${reusedVersion.generationId}`)

    if (reusedGeneration.input?.maskSourceRecordId !== masked.id) {
      throw new Error(
        `Reuse then Generate attached to ${String(reusedGeneration.input?.maskSourceRecordId)} instead of ${masked.id}`,
      )
    }

    if ((await visibleCardCount(server)) !== cardsBefore) {
      throw new Error('Reuse then Generate created a new History card')
    }

    console.log(
      `mask reuse record ${String(context.width)}: plain asked nothing, mask restored and attached`,
    )
  } finally {
    await deleteRecord(server, plain.id).catch(() => null)
    await deleteRecord(server, layerOne.id).catch(() => null)
    await deleteRecord(server, layerTwo.id).catch(() => null)

    if (maskSource !== null) {
      await deleteRecord(server, maskSource.id).catch(() => null)
    }

    if (masked !== null) {
      await deleteRecord(server, masked.id).catch(() => null)
    }
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/tools/**',
  'src/features/history/**',
  'src/features/image-generator/**',
]

export const maskReuseCases = [
  {
    name: 'mask-reuse/restores-mask-mode',
    run: maskReuseCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
  {
    name: 'mask-reuse/restores-ref-boxes',
    run: maskRefBoxCase,
  },
  {
    name: 'mask-reuse/restores-own-input',
    run: maskReuseRecordCase,
    serverEnv: { OPENROUTER_MOCK: '1', E2E_MOCK_IMAGE_FIXTURE: TEXTURED_FIXTURE },
  },
]
