import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'

import { setDpr } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

import { deleteRecord, openMaskOnGeneration } from './mask-mode.mjs'

const WAIT_MS = 30_000
const EDITOR = '[data-mask-editor]'
const IMAGE_BOX = '[data-mask-image-box]'
const AREA = '[data-mask-area-rect]'
const LAYER_REF = '[data-mask-layer-ref]'

const DROP_IMAGE_EMPTY = await sharp({
  create: {
    width: 28,
    height: 20,
    channels: 3,
    background: { r: 210, g: 70, b: 40 },
  },
})
  .png()
  .toBuffer()

const DROP_IMAGE_AREA = await sharp({
  create: {
    width: 20,
    height: 28,
    channels: 3,
    background: { r: 40, g: 120, b: 210 },
  },
})
  .png()
  .toBuffer()

async function captureProof(params) {
  const { driver, name } = params

  await setDpr(driver, 2)
  await driver.waitFor('window.devicePixelRatio === 2', WAIT_MS, 'the DPR 2 viewport')
  const file = await driver.captureScreenshot(name)

  console.log(`# screenshot ${file}`)
  // Clearing the override drops the emulated width back to the real window and
  // moves the stage between measuring the drop point and dispatching it.
  await setDpr(driver, 1)
  await driver.waitFor('window.devicePixelRatio === 1', WAIT_MS, 'the restored viewport')
}

async function readImageBox(driver) {
  return driver.evaluate(`(() => {
    const node = document.querySelector(${JSON.stringify(IMAGE_BOX)})
    if (node === null) return null
    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
  })()`)
}

async function dropFileViaCdp(params) {
  const { driver, filePath, fractionX, fractionY } = params
  const box = await readImageBox(driver)

  if (box === null) {
    throw new Error('The mask image box has no rect')
  }

  const base64 = await fs.readFile(filePath).then((buffer) => {
    return buffer.toString('base64')
  })
  const x = box.left + box.width * fractionX
  const y = box.top + box.height * fractionY
  const data = {
    items: [{ mimeType: 'image/png', data: base64, title: path.basename(filePath) }],
    files: [filePath],
    dragOperationsMask: 1,
  }

  await driver.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data })
  await driver.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data })
  await driver.send('Input.dispatchDragEvent', { type: 'drop', x, y, data })
}

async function areaCenterFraction(driver) {
  return driver.evaluate(`(() => {
    const box = document.querySelector(${JSON.stringify(IMAGE_BOX)})
    const area = document.querySelector(${JSON.stringify(AREA)})
    if (box === null || area === null) return null
    const boxRect = box.getBoundingClientRect()
    const rect = area.getBoundingClientRect()
    if (boxRect.width <= 0 || boxRect.height <= 0) return null
    return {
      fractionX: (rect.left + rect.width / 2 - boxRect.left) / boxRect.width,
      fractionY: (rect.top + rect.height / 2 - boxRect.top) / boxRect.height,
    }
  })()`)
}

async function waitLayerRefImage(driver) {
  await driver.waitFor(
    `(() => {
      const img = document.querySelector(${JSON.stringify(LAYER_REF)})
      return img !== null && img.getAttribute('src') !== null && img.naturalWidth > 0
    })()`,
    WAIT_MS,
    'the dropped layer reference image',
  )
}

async function maskFileDropCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e mask file drop ${String(Date.now())}`)
  const emptyPath = path.join(os.tmpdir(), `mask-file-drop-empty-${String(Date.now())}.png`)
  const areaPath = path.join(os.tmpdir(), `mask-file-drop-area-${String(Date.now())}.png`)

  await fs.writeFile(emptyPath, DROP_IMAGE_EMPTY)
  await fs.writeFile(areaPath, DROP_IMAGE_AREA)

  try {
    await openMaskOnGeneration(context, 'drop files on the mask')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(`${EDITOR} ${IMAGE_BOX}`)})`,
      WAIT_MS,
      'the mask stage image box',
    )

    await dropFileViaCdp({ driver, filePath: emptyPath, fractionX: 0.3, fractionY: 0.35 })
    await driver.waitFor(
      `window.__e2e.all(${JSON.stringify(AREA)}).length === 1 && window.__e2e.all(${JSON.stringify(LAYER_REF)}).length === 1`,
      WAIT_MS,
      'a layer from the file dropped on empty canvas',
    )
    await waitLayerRefImage(driver)

    const placement = await areaCenterFraction(driver)

    if (
      placement === null ||
      Math.abs(placement.fractionX - 0.3) > 0.08 ||
      Math.abs(placement.fractionY - 0.35) > 0.08
    ) {
      throw new Error(`The dropped layer is not at the drop position: ${JSON.stringify(placement)}`)
    }

    if (process.env.E2E_MASK_SHOT === '1') {
      await captureProof({ driver, name: `r50-mask-file-drop-empty-${String(width)}` })
    }

    const firstRefSrc = await driver.evaluate(
      `document.querySelector(${JSON.stringify(LAYER_REF)})?.getAttribute('src') ?? ''`,
    )
    const box = await areaCenterFraction(driver)

    if (box === null) {
      throw new Error('The dropped area has no center')
    }

    await dropFileViaCdp({
      driver,
      filePath: areaPath,
      fractionX: box.fractionX,
      fractionY: box.fractionY,
    })
    await driver.waitFor(
      `(() => {
        const ref = document.querySelector(${JSON.stringify(LAYER_REF)})
        const src = ref?.getAttribute('src') ?? ''
        return window.__e2e.all(${JSON.stringify(AREA)}).length === 1 &&
          src !== '' && src !== ${JSON.stringify(firstRefSrc)} &&
          ref !== null && ref.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the dropped file to link to the existing layer',
    )

    if (process.env.E2E_MASK_SHOT === '1') {
      await captureProof({ driver, name: `r50-mask-file-drop-area-${String(width)}` })
    }

    console.log('# file drops added a layer on empty canvas and linked an existing area')
  } finally {
    await fs.rm(emptyPath, { force: true })
    await fs.rm(areaPath, { force: true })
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/tools/**', 'src/features/shared/**', 'src/lib/**']

export const maskFileDropCases = [
  {
    name: 'mask/file-drop',
    run: maskFileDropCase,
  },
]
