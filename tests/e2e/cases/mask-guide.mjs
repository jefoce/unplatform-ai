import path from 'node:path'

import sharp from 'sharp'

import {
  clickGenerate,
  dragPickerTileToStage,
  fillMaskAreaText,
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
const OUTSIDE_TOLERANCE = 0
const INSIDE_TOLERANCE = 12

async function rawFrame(file) {
  return sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
}

function channelMax(first, second) {
  return Math.max(
    Math.abs(first[0] - second[0]),
    Math.abs(first[1] - second[1]),
    Math.abs(first[2] - second[2]),
  )
}

/**
 * Maps the provider file from the generation record into the source frame the
 * same way the server does, so its pixels line up with the source and the mask.
 */
async function frameModel(params) {
  const { modelPath, frame, width, height } = params
  const model = sharp(modelPath)

  if (frame === null || frame === undefined) {
    return model
      .resize({ width, height, fit: 'fill' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  }

  if (frame.mode === 'area-crop' && frame.box !== null) {
    const sized = await model
      .resize({ width: frame.box.width, height: frame.box.height, fit: 'fill' })
      .png()
      .toBuffer()

    return sharp(sized)
      .extend({
        top: frame.box.y,
        left: frame.box.x,
        bottom: frame.sourceHeight - frame.box.y - frame.box.height,
        right: frame.sourceWidth - frame.box.x - frame.box.width,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  }

  const scaled = await model
    .resize({ width: frame.frameWidth, height: frame.frameHeight, fit: 'fill' })
    .png()
    .toBuffer()

  return sharp(scaled)
    .extract({ left: frame.padX, top: frame.padY, width, height })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
}

/**
 * The server fits the model to the unchanged ring before the paste. A plain
 * least-squares fit over that ring reproduces it, so the composite can be
 * checked against the fitted model instead of the raw provider colour.
 */
function ringFit(params) {
  const { source, model, union } = params
  const gains = []
  const biases = []

  for (let channel = 0; channel < 3; channel += 1) {
    let count = 0
    let sourceSum = 0
    let modelSum = 0
    let modelSquares = 0
    let productSum = 0

    for (let index = 0; index < union.length; index += 1) {
      if ((union[index] ?? 0) !== 0 || (model.data[index * 4 + 3] ?? 0) === 0) {
        continue
      }

      const modelValue = model.data[index * 4 + channel] ?? 0
      const sourceValue = source.data[index * 4 + channel] ?? 0

      count += 1
      sourceSum += sourceValue
      modelSum += modelValue
      modelSquares += modelValue * modelValue
      productSum += modelValue * sourceValue
    }

    const variance = count * modelSquares - modelSum * modelSum
    let gain = 1
    let bias = count === 0 ? 0 : (sourceSum - modelSum) / count

    if (variance >= 1e-3) {
      gain = (count * productSum - modelSum * sourceSum) / variance
      gain = Math.min(4, Math.max(0.25, gain))
      bias = (sourceSum - gain * modelSum) / count
    }

    gains.push(gain)
    biases.push(bias)
  }

  return { gains, biases }
}

function applyFit(params) {
  const { model, gains, biases } = params
  const data = Buffer.from(model.data)

  for (let index = 0; index < data.length; index += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = (gains[channel] ?? 1) * (data[index + channel] ?? 0) + (biases[channel] ?? 0)
      data[index + channel] = Math.round(Math.min(255, Math.max(0, value)))
    }
  }

  return data
}

/**
 * Outside the union mask every sampled pixel must equal the base. Inside a
 * full coverage pixel the colour must follow the colour-fitted model.
 */
async function assertComposite(params) {
  const { basePath, editedPath, generatedPath, maskPaths, frame } = params
  const base = await rawFrame(basePath)
  const edited = await rawFrame(editedPath)
  const { width, height } = base.info
  const union = new Uint8Array(width * height)

  for (const maskPath of maskPaths) {
    const mask = await sharp(maskPath)
      .greyscale()
      .resize({ width, height, fit: 'fill' })
      .raw()
      .toBuffer()

    for (let index = 0; index < union.length; index += 1) {
      union[index] = Math.max(union[index] ?? 0, mask[index] ?? 0)
    }
  }

  const model = await frameModel({ modelPath: generatedPath, frame, width, height })
  const { gains, biases } = ringFit({ source: base, model, union })
  const fitted = applyFit({ model, gains, biases })
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 24))
  let outside = 0
  let inside = 0

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const offset = (y * width + x) * 4
      const pixel = [edited.data[offset], edited.data[offset + 1], edited.data[offset + 2]]

      if (union[y * width + x] === 0) {
        const basePixel = [base.data[offset], base.data[offset + 1], base.data[offset + 2]]

        if (channelMax(pixel, basePixel) > OUTSIDE_TOLERANCE) {
          throw new Error(`The composite changed outside pixel ${String(x)},${String(y)}`)
        }

        outside += 1
      }

      if (union[y * width + x] === 255) {
        const fittedPixel = [fitted[offset], fitted[offset + 1], fitted[offset + 2]]

        if (channelMax(pixel, fittedPixel) <= INSIDE_TOLERANCE) {
          inside += 1
        }
      }
    }
  }

  if (outside === 0 || inside === 0) {
    throw new Error(
      `The composite sampled ${String(outside)} outside and ${String(inside)} inside pixels`,
    )
  }
}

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
  const source = await seedImage(server, `e2e mask guide ${String(width)}`, {
    aspectRatio: '16:9',
  })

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

  // The painted first area needs a description before Generate enables.
  await fillMaskAreaText(driver, 'replace the robot')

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

  const generatedOutput = generated.outputs?.[0]

  if (generatedOutput === undefined) {
    throw new Error('The guide generation has no output')
  }

  const basePath = path.join(server.storageRoot, 'images', path.basename(output.file))
  const generatedPath = path.join(server.storageRoot, 'images', path.basename(generatedOutput.file))
  const editedPath = path.join(server.storageRoot, version.file)
  const maskPaths = (version.masks ?? []).map((mask) => {
    return path.join(server.storageRoot, mask)
  })

  if (maskPaths.length === 0) {
    throw new Error('The guide version stored no masks')
  }

  await assertComposite({
    basePath,
    editedPath,
    generatedPath,
    maskPaths,
    frame: generated.input?.maskFrame ?? null,
  })
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**']

export const maskGuideCases = [
  {
    name: 'mask-guide/api-model',
    run: maskGuideCase,
  },
]
