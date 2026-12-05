import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import {
  clickGenerate,
  dragPickerTileToStage,
  gotoTab,
  openApp,
  pickerTab,
  resetLocal,
  setPrompt,
} from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const SERVER_WAIT_MS = 60_000
const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'
const AREA_TWO_LINE = /Area 2 \([^)]+, x \d+–\d+%, y \d+–\d+%\): .*image/i

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function waitMediaPicker(driver) {
  await driver.waitFor(
    `document.querySelector('[aria-label="Close picker"]') !== null`,
    WAIT_MS,
    'the media picker',
  )
}

async function clickFirstUse(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Use ')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No generation tile in the picker')
  }
}

async function paintStroke(driver, yFraction) {
  await driver.clickText('Brush')

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null) {
    throw new Error('The mask canvas has no rect')
  }

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * yFraction
  const endX = startX + rect.width * 0.2

  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 20; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 20,
      y: startY,
      button: 'left',
      buttons: 1,
    })
    await sleep(20)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await driver.waitFor(
    `(document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? '') !== 'empty'`,
    WAIT_MS,
    'the painted mask buffer',
  )
}

async function waitForMaskEdit(server, recordId) {
  const deadline = Date.now() + SERVER_WAIT_MS

  while (Date.now() < deadline) {
    const stack = await server.api(`/api/edits/${recordId}`).catch(() => {
      return null
    })

    if (stack !== null) {
      const version = (stack.versions ?? []).find((entry) => {
        return entry.label === 'Mask edit'
      })

      if (version !== undefined) {
        return { stack, version }
      }
    }

    await sleep(300)
  }

  throw new Error('No Mask edit version appeared on the source card')
}

async function differingOutsideMasks(params) {
  const { originalPath, editedPath, maskPaths } = params
  const original = await sharp(originalPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const edited = await sharp(editedPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = original.info
  const masks = await Promise.all(
    maskPaths.map(async (maskPath) => {
      return sharp(maskPath).resize(width, height, { fit: 'fill' }).greyscale().raw().toBuffer()
    }),
  )

  let differing = 0

  for (let index = 0; index < width * height; index += 1) {
    const isInside = masks.some((mask) => {
      return (mask[index] ?? 0) > 0
    })

    if (isInside) {
      continue
    }

    const offset = index * 4

    for (let channel = 0; channel < 4; channel += 1) {
      if ((original.data[offset + channel] ?? 0) !== (edited.data[offset + channel] ?? 0)) {
        differing += 1
        break
      }
    }
  }

  return differing
}

async function selectApiModel(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the image model picker',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return node.innerText.includes('Nano Banana 2')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No Gemini API model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    WAIT_MS,
    'the model picker to close',
  )
}

async function waitForGuideRecord(server) {
  const deadline = Date.now() + SERVER_WAIT_MS

  while (Date.now() < deadline) {
    try {
      const page = await server.api('/api/images?limit=20')
      const record = (page.items ?? []).find((entry) => {
        return AREA_TWO_LINE.test(entry.input?.prompt ?? '') && entry.status === 'completed'
      })

      if (record !== undefined) {
        return record
      }
    } catch {
      // The list route may not be ready during the first poll.
    }

    await sleep(500)
  }

  throw new Error('No guide generation record')
}

async function maskGuideCase(context) {
  const { driver, server, width } = context
  const source = await seedImage(server, `e2e mask guide ${String(width)}`)

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.imageDraft])
  await gotoTab(driver, 'Image')
  await selectApiModel(driver)
  await setPrompt(driver, 'keep the scene')
  await driver.waitFor(
    `(() => {
      const button = document.querySelector('[aria-label="Mask"]')
      return button !== null && !button.disabled
    })()`,
    WAIT_MS,
    'an enabled mask button',
  )

  await driver.clickLabel('Mask')
  await waitMediaPicker(driver)
  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.all('button[aria-label^="Use "]').length > 0`,
    WAIT_MS,
    'a generation tile for the mask primary',
  )
  await clickFirstUse(driver)
  await driver.waitFor(`window.__e2e.exists('[data-mask-reference-card]')`, 15_000, 'the mask card')

  await driver.clickLabel('Open mask')
  await driver.waitFor(`window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`, WAIT_MS, 'the editor')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-refs-area]') && window.__e2e.exists('[data-mask-picker]') && window.__e2e.exists('[data-mask-bar]')`,
    WAIT_MS,
    'the refs area, the embedded picker and the action bar',
  )

  await paintStroke(driver, 0.5)

  await pickerTab(driver, 'Generations')
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-picker] [aria-label^="Use "]')`,
    WAIT_MS,
    'a generation tile in the mask picker',
  )
  await dragPickerTileToStage(
    driver,
    '[data-mask-picker] [data-picker-tile]',
    '[data-mask-stage]',
    0.7,
    0.7,
  )
  await driver.waitFor(
    `window.__e2e.exists('[data-mask-refs-area] [data-mask-layer-ref]')`,
    WAIT_MS,
    'the mask layer with its reference',
  )
  await driver.waitFor(
    `(() => {
      const button = window.__e2e.all('[data-mask-actions] button').find((node) => node.innerText.trim() === 'Apply')
      return button !== undefined && !button.disabled
    })()`,
    WAIT_MS,
    'the Apply button to enable after painted masks',
  )

  const applied = await driver.evaluate(`(() => {
    const button = window.__e2e.all('[data-mask-actions] button').find((node) => node.innerText.trim() === 'Apply')
    if (button === undefined || button.disabled) return false
    button.click()
    return true
  })()`)

  if (!applied) {
    throw new Error('The Apply button is missing or disabled')
  }

  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    WAIT_MS,
    'the editor to close',
  )
  // The apply persists mask files before the draft gets its areas. Wait for that write.
  await driver.waitFor(
    `(() => {
      const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
      if (raw === null) return false
      const state = JSON.parse(raw).state
      const areas = state?.maskDoc?.areas ?? []
      return state?.maskMode !== null && areas.some((area) => area.maskFile !== null)
    })()`,
    WAIT_MS,
    'the applied mask in the draft',
  )

  const draft = await driver.evaluate(`(() => {
    const raw = window.localStorage.getItem(${JSON.stringify(STORAGE_KEYS.imageDraft)})
    if (raw === null) return null
    const state = JSON.parse(raw).state
    const areas = state?.maskDoc?.areas ?? []
    return {
      prompt: state?.prompt ?? '',
      areaFiles: areas.flatMap((area) => (area.maskFile === null ? [] : [area.maskFile])),
      maskMode: state?.maskMode ?? null,
    }
  })()`)

  if (draft === null || !AREA_TWO_LINE.test(draft.prompt)) {
    throw new Error(
      `The guide prompt was ${JSON.stringify(draft?.prompt)} (areas ${String(draft?.areaFiles.length ?? 0)})`,
    )
  }

  // The empty first area needs a description before Generate enables.
  await setPrompt(driver, draft.prompt.replaceAll('<describe the change>', 'replace the robot'))

  await clickGenerate(driver)

  const generated = await waitForGuideRecord(server)
  const { version } = await waitForMaskEdit(server, source.id)
  const output = source.outputs[0]

  if (generated.input?.maskMode?.transport !== 'guide') {
    throw new Error(`The guide transport was ${JSON.stringify(generated.input?.maskMode)}`)
  }

  if (generated.status !== 'completed') {
    throw new Error(`The guide generation was ${generated.status}: ${generated.error ?? ''}`)
  }

  if (generated.input?.maskSourceRecordId === undefined) {
    throw new Error('The guide generation lost its source card id')
  }

  if (generated.input.maskSourceRecordId !== source.id) {
    throw new Error(
      `The guide source card was ${generated.input.maskSourceRecordId}, expected ${source.id}`,
    )
  }

  if ((generated.input?.maskMode?.regions ?? []).length < 2) {
    throw new Error('The generated record lost a region')
  }

  const areaOne = (generated.input?.maskMode?.regions ?? []).find((entry) => {
    return entry.index === 2
  })

  if (areaOne === undefined || areaOne.refIds.length === 0) {
    throw new Error(
      `The generated record lost the area 2 ref: ${JSON.stringify(generated.input?.maskMode?.regions)}`,
    )
  }

  if ((generated.input?.maskRefIds ?? []).length === 0) {
    throw new Error('The generated record lost its mask refs')
  }

  if (!AREA_TWO_LINE.test(generated.input.prompt)) {
    throw new Error(`The generated prompt lost the area 2 ref: ${generated.input.prompt}`)
  }

  if (output === undefined) {
    throw new Error('The source card has no output')
  }

  const originalPath = path.join(server.storageRoot, 'images', path.basename(output.file))
  const editedPath = path.join(server.storageRoot, version.file)
  const maskPaths = draft.areaFiles.map((maskId) => {
    return path.join(server.storageRoot, 'masks', `${maskId}.png`)
  })

  await fs.access(editedPath)

  const differing = await differingOutsideMasks({ originalPath, editedPath, maskPaths })

  if (differing !== 0) {
    throw new Error(`${String(differing)} pixels outside the masks differ from the original`)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskGuideCases = [
  {
    name: 'mask-guide/api-model',
    run: maskGuideCase,
  },
]
