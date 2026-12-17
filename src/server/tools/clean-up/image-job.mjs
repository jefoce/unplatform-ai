// @ts-check
import sharp from '../onnx/sharp-engine.mjs'

import { clampByte } from '../onnx/image-bytes.mjs'
import { decodeRgba, encodeRaw, readMetadata } from '../onnx/image-decode.mjs'
import { dilateMask, featherMask, growMask } from '../onnx/mask-ops.mjs'

/**
 * @typedef {object} CleanUpTunables
 * @property {number} side
 * @property {number} maskDilate
 * @property {number} maskThreshold
 * @property {number} minCropSide
 * @property {number} cropMargin
 * @property {number} pasteFeather
 */

/**
 * @typedef {object} CleanUpImageJob
 * @property {number} id
 * @property {string} modelPath
 * @property {'migan'|'lama'} kind
 * @property {string} sourcePath
 * @property {ArrayBuffer} mask
 * @property {number} maxImagePixels
 * @property {CleanUpTunables} tunables
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} Bbox
 * @property {number} left
 * @property {number} top
 * @property {number} width
 * @property {number} height
 */

/**
 * @param {Uint8Array} mask
 * @returns {boolean}
 */
function maskHasContent(mask) {
  for (const value of mask) {
    if (value > 0) {
      return true
    }
  }

  return false
}

/**
 * @param {{ mask: Uint8Array, width: number, height: number }} params
 * @returns {Bbox | null}
 */
function maskBounds(params) {
  const { mask, width, height } = params
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) === 0) {
        continue
      }

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0) {
    return null
  }

  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

/**
 * @param {number} value
 * @param {number} low
 * @param {number} high
 * @returns {number}
 */
function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value))
}

/**
 * @param {CleanUpTunables} tunables
 * @param {number} imageWidth
 * @param {number} imageHeight
 * @param {Bbox} bbox
 */
function cleanUpCrop(tunables, imageWidth, imageHeight, bbox) {
  const longest = Math.max(bbox.width, bbox.height)
  const side = Math.max(tunables.minCropSide, Math.round(longest * tunables.cropMargin))
  const shorter = Math.min(imageWidth, imageHeight)

  if (side > shorter) {
    const squareSide = Math.max(imageWidth, imageHeight)

    return {
      left: 0,
      top: 0,
      width: imageWidth,
      height: imageHeight,
      squareSide,
      offsetX: Math.floor((squareSide - imageWidth) / 2),
      offsetY: Math.floor((squareSide - imageHeight) / 2),
    }
  }

  const centerX = bbox.left + bbox.width / 2
  const centerY = bbox.top + bbox.height / 2
  const left = clamp(Math.round(centerX - side / 2), 0, imageWidth - side)
  const top = clamp(Math.round(centerY - side / 2), 0, imageHeight - side)

  return { left, top, width: side, height: side, squareSide: side, offsetX: 0, offsetY: 0 }
}

/**
 * @param {{ width: number, height: number, data: Uint8ClampedArray }} source
 * @param {ReturnType<typeof cleanUpCrop>} crop
 * @returns {Uint8ClampedArray}
 */
function cropSquare(source, crop) {
  const side = crop.squareSide
  const out = new Uint8ClampedArray(side * side * 3)

  for (let y = 0; y < side; y += 1) {
    const sy = crop.top + clamp(y - crop.offsetY, 0, crop.height - 1)

    for (let x = 0; x < side; x += 1) {
      const sx = crop.left + clamp(x - crop.offsetX, 0, crop.width - 1)
      const sourceOffset = (sy * source.width + sx) * 4
      const targetOffset = (y * side + x) * 3

      out[targetOffset] = source.data[sourceOffset] ?? 0
      out[targetOffset + 1] = source.data[sourceOffset + 1] ?? 0
      out[targetOffset + 2] = source.data[sourceOffset + 2] ?? 0
    }
  }

  return out
}

/**
 * @param {{ mask: Uint8Array, imageWidth: number, crop: ReturnType<typeof cleanUpCrop> }} params
 * @returns {Uint8Array}
 */
function cropMaskSquare(params) {
  const { mask, imageWidth, crop } = params
  const side = crop.squareSide
  const out = new Uint8Array(side * side)

  for (let y = 0; y < crop.height; y += 1) {
    for (let x = 0; x < crop.width; x += 1) {
      const sourceIndex = (crop.top + y) * imageWidth + crop.left + x
      const targetIndex = (y + crop.offsetY) * side + x + crop.offsetX

      out[targetIndex] = mask[sourceIndex] ?? 0
    }
  }

  return out
}

/**
 * @param {number} side
 * @param {Uint8Array} mask
 * @param {CleanUpTunables} tunables
 * @returns {Promise<Uint8Array>}
 */
async function resizeMaskToModel(side, mask, tunables) {
  const resized = await resizedMaskData(side, mask, tunables.side)
  const out = new Uint8Array(resized.length)

  for (const [index, value] of resized.entries()) {
    out[index] = value > tunables.maskThreshold ? 255 : 0
  }

  return dilateMask({
    mask: out,
    width: tunables.side,
    height: tunables.side,
    radius: tunables.maskDilate,
  })
}

/**
 * @param {number} side
 * @param {Uint8Array} mask
 * @param {number} target
 * @returns {Promise<Uint8Array>}
 */
async function resizedMaskData(side, mask, target) {
  const buffer = await sharp(Buffer.from(mask), { raw: { width: side, height: side, channels: 1 } })
    .resize(target, target, { kernel: 'nearest' })
    .toColourspace('b-w')
    .raw()
    .toBuffer()

  return new Uint8Array(buffer)
}

/**
 * @param {{ image: { width: number, height: number, data: Uint8ClampedArray }, side: number }} params
 * @returns {Promise<Buffer>}
 */
async function resizeModelResult(params) {
  const { image, side } = params

  return sharp(Buffer.from(image.data), {
    raw: { width: image.width, height: image.height, channels: 3 },
  })
    .resize(side, side, { kernel: 'lanczos3' })
    .raw()
    .toBuffer()
}

/**
 * @param {{ image: Uint8ClampedArray, side: number, target: number }} params
 * @returns {Promise<Buffer>}
 */
async function resizeImage(params) {
  const { image, side, target } = params

  return sharp(Buffer.from(image), { raw: { width: side, height: side, channels: 3 } })
    .resize(target, target, { kernel: 'lanczos3' })
    .raw()
    .toBuffer()
}

/**
 * @param {{ mask: Uint8Array, width: number, height: number, tunables: CleanUpTunables }} params
 * @returns {Uint8Array}
 */
function paintAlpha(params) {
  const { mask, width, height, tunables } = params
  const grown = growMask({ mask, width, height, px: tunables.pasteFeather })

  return featherMask({ mask: grown, width, height, px: tunables.pasteFeather })
}

/**
 * @param {{ source: { width: number, height: number, data: Uint8ClampedArray }, model: Buffer, crop: ReturnType<typeof cleanUpCrop>, alpha: Uint8Array }} params
 * @returns {Buffer}
 */
function composeResult(params) {
  const { source, model, crop, alpha } = params
  const out = Buffer.from(Buffer.from(source.data))

  for (let y = 0; y < crop.height; y += 1) {
    for (let x = 0; x < crop.width; x += 1) {
      const sx = crop.left + x
      const sy = crop.top + y
      const index = sy * source.width + sx
      const coverage = alpha[index] ?? 0

      if (coverage === 0) {
        continue
      }

      const weight = coverage / 255
      const modelOffset = (y * crop.width + x) * 3
      const outOffset = index * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const over = model[modelOffset + channel] ?? 0
        const under = out[outOffset + channel] ?? 0

        out[outOffset + channel] = clampByte(over * weight + under * (1 - weight))
      }
    }
  }

  return out
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore} _core
 * @param {CleanUpImageJob} job
 * @param {(message: any) => Promise<any>} runInfer
 * @returns {Promise<{ result: { type: string, id: number, width: number, height: number, data: ArrayBuffer, mask?: ArrayBuffer, ext?: string, hasAlpha?: boolean, epUsed?: string, isNoFaces?: boolean, isGray?: boolean }, transfer: ArrayBuffer[] }>}
 */
export async function runCleanUpImageJob(_core, job, runInfer) {
  const metadata = await readMetadata(job.sourcePath, job.maxImagePixels)
  const source = await decodeRgba(job.sourcePath, job.maxImagePixels)
  const mask = new Uint8Array(job.mask)
  const tunables = job.tunables

  if (!maskHasContent(mask)) {
    throw new Error('The clean up mask is empty')
  }

  const bounds = maskBounds({ mask, width: source.width, height: source.height })

  if (bounds === null) {
    throw new Error('The clean up mask is empty')
  }

  const crop = cleanUpCrop(tunables, source.width, source.height, bounds)
  const square = cropSquare(source, crop)
  const squareMask = cropMaskSquare({ mask, imageWidth: source.width, crop })

  const [modelImage, modelMask] = await Promise.all([
    resizeImage({ image: square, side: crop.squareSide, target: tunables.side }),
    resizeMaskToModel(crop.squareSide, squareMask, tunables),
  ])

  const reply = await runInfer({
    type: 'inpaint',
    id: job.id,
    modelPath: job.modelPath,
    kind: job.kind,
    width: tunables.side,
    height: tunables.side,
    data: new Uint8Array(modelImage).buffer,
    mask: modelMask.buffer,
    idleMs: job.idleMs,
  })
  const modelAtCrop = await resizeModelResult({
    image: {
      width: tunables.side,
      height: tunables.side,
      data: new Uint8ClampedArray(reply.result.data),
    },
    side: crop.squareSide,
  })
  const alpha = paintAlpha({ mask, width: source.width, height: source.height, tunables })
  const pixels = composeResult({ source, model: modelAtCrop, crop, alpha })
  const encoded = await encodeRaw(
    new Uint8ClampedArray(pixels),
    source.width,
    source.height,
    4,
    metadata.format === 'jpeg' ? 'jpeg' : metadata.format === 'webp' ? 'webp' : 'png',
  )
  const bytes = /** @type {ArrayBuffer} */ (
    encoded.data.buffer.slice(
      encoded.data.byteOffset,
      encoded.data.byteOffset + encoded.data.byteLength,
    )
  )

  return {
    result: {
      type: 'image',
      id: job.id,
      width: source.width,
      height: source.height,
      ext: encoded.ext,
      hasAlpha: metadata.hasAlpha,
      data: bytes,
      epUsed: reply.result.epUsed,
    },
    transfer: [bytes],
  }
}
