// @ts-check
import sharp from 'sharp'

import { decodeRgb, encodePng } from '../onnx/image-decode.mjs'

/**
 * @typedef {import('../onnx/image-decode.mjs').RawImage} DecodedImage
 * @typedef {{ width: number, height: number, left: number, top: number }} ContentRect
 * @typedef {{ width: number, height: number, fit: string, kernel: string, normalization: string }} MattingModel
 */

/**
 * @param {{ width: number, height: number, model: MattingModel }} params
 * @returns {ContentRect}
 */
export function contentRect(params) {
  const { width, height, model } = params
  const scale = Math.min(model.width / width, model.height / height)
  const contentWidth = Math.max(1, Math.round(width * scale))
  const contentHeight = Math.max(1, Math.round(height * scale))

  return {
    width: contentWidth,
    height: contentHeight,
    left: Math.floor((model.width - contentWidth) / 2),
    top: Math.floor((model.height - contentHeight) / 2),
  }
}

/**
 * Stretch fills the model square. Letterbox pads with black bars.
 * @param {{ buffer: DecodedImage, model: MattingModel }} params
 * @returns {Promise<{ buffer: DecodedImage, content: ContentRect | null }>}
 */
export async function prepareMattingInput(params) {
  const { buffer, model } = params
  const content =
    model.fit === 'letterbox'
      ? contentRect({ width: buffer.width, height: buffer.height, model })
      : null

  let targetWidth = model.width
  let targetHeight = model.height

  if (content !== null) {
    targetWidth = content.width
    targetHeight = content.height
  }

  const pixels = Buffer.from(buffer.data.buffer, buffer.data.byteOffset, buffer.data.byteLength)
  let pipeline = sharp(pixels, {
    raw: { width: buffer.width, height: buffer.height, channels: 3 },
  }).resize(targetWidth, targetHeight, { fit: 'fill', kernel: /** @type {any} */ (model.kernel) })

  if (content !== null) {
    pipeline = pipeline.extend({
      top: content.top,
      left: content.left,
      right: model.width - content.width - content.left,
      bottom: model.height - content.height - content.top,
      background: { r: 0, g: 0, b: 0 },
    })
  }

  const decoded = await pipeline.raw().toBuffer({ resolveWithObject: true })

  return {
    buffer: {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: 3,
      data: new Uint8ClampedArray(decoded.data),
      hasAlpha: false,
    },
    content,
  }
}

/**
 * @param {{ mask: Float32Array, width: number, height: number, targetWidth: number, targetHeight: number, kernel: string }} params
 * @returns {Promise<Float32Array>}
 */
async function resizeMask(params) {
  const { mask, width, height, targetWidth, targetHeight, kernel } = params
  const bytes = Uint8ClampedArray.from(mask, (value) => {
    return Math.round(value * 255)
  })

  const decoded = await sharp(Buffer.from(bytes), {
    raw: { width, height, channels: 1 },
  })
    .resize(targetWidth, targetHeight, { fit: 'fill', kernel: /** @type {any} */ (kernel) })
    .toColourspace('b-w')
    .raw()
    .toBuffer({ resolveWithObject: true })

  return Float32Array.from(decoded.data, (value) => {
    return value / 255
  })
}

/**
 * @param {{ mask: Float32Array, width: number, height: number, original: DecodedImage, content: ContentRect | null, kernel: string }} params
 * @returns {Promise<Float32Array>}
 */
export async function maskAlpha(params) {
  const { mask, width, height, original, content, kernel } = params
  let cropped = mask
  let cropWidth = width
  let cropHeight = height

  if (content !== null) {
    cropped = new Float32Array(content.width * content.height)

    for (let row = 0; row < content.height; row += 1) {
      const from = (row + content.top) * width + content.left
      const to = row * content.width

      cropped.set(mask.subarray(from, from + content.width), to)
    }

    cropWidth = content.width
    cropHeight = content.height
  }

  return resizeMask({
    mask: cropped,
    width: cropWidth,
    height: cropHeight,
    targetWidth: original.width,
    targetHeight: original.height,
    kernel,
  })
}

/**
 * @param {{ rgb: DecodedImage, alpha: Uint8ClampedArray }} params
 * @returns {DecodedImage}
 */
export function composeRgba(params) {
  const { rgb, alpha } = params

  if (alpha.length !== rgb.width * rgb.height) {
    throw new Error('The matting mask does not match the image size')
  }

  const data = new Uint8ClampedArray(rgb.width * rgb.height * 4)

  for (let index = 0; index < alpha.length; index += 1) {
    const source = index * 3
    const target = index * 4

    data[target] = rgb.data[source] ?? 0
    data[target + 1] = rgb.data[source + 1] ?? 0
    data[target + 2] = rgb.data[source + 2] ?? 0
    data[target + 3] = alpha[index] ?? 0
  }

  return { width: rgb.width, height: rgb.height, channels: 4, data, hasAlpha: true }
}

/**
 * @param {Float32Array} mask
 * @param {'soft' | 'hard'} edge
 * @param {number} threshold
 * @returns {Uint8ClampedArray}
 */
export function edgeAlpha(mask, edge, threshold) {
  return Uint8ClampedArray.from(mask, (value) => {
    if (edge === 'hard') {
      return value >= threshold ? 255 : 0
    }

    return Math.round(Math.max(0, Math.min(1, value)) * 255)
  })
}

/**
 * @param {DecodedImage} rgba
 * @returns {Promise<{ data: Buffer, ext: string }>}
 */
async function encodeRgba(rgba) {
  const bytes = await encodePng(rgba.data, rgba.width, rgba.height, rgba.channels ?? 4)

  return { data: bytes, ext: 'png' }
}

/**
 * @param {Float32Array} mask
 * @param {number} width
 * @param {number} height
 * @returns {Promise<Buffer>}
 */
async function encodeMask(mask, width, height) {
  const bytes = Uint8ClampedArray.from(mask, (value) => {
    return Math.round(value * 255)
  })

  return encodePng(bytes, width, height, 1)
}

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore | null} core
 * @param {Record<string, any>} job
 * @param {((core: any, request: any) => Promise<any>) | null} runMaskInfer
 * @returns {Promise<{ result: { type: string, id: number, width: number, height: number, data: ArrayBuffer, mask?: ArrayBuffer, ext?: string, hasAlpha?: boolean, epUsed?: string, isNoFaces?: boolean, isGray?: boolean }, transfer: ArrayBuffer[] }>}
 */
export async function runMattingImageJob(core, job, runMaskInfer) {
  const original = await decodeRgb(job.sourcePath ?? job.sourceData, job.maxImagePixels)
  const model = /** @type {MattingModel & { epUsed?: string }} */ (job.model)
  const prepared = await prepareMattingInput({ buffer: original, model })

  let mask
  let epUsed = 'mock'

  if (job.mock) {
    mask = mockMask(prepared.buffer)
  } else {
    if (core === null || runMaskInfer === null) {
      throw new Error('The matting child has no model client')
    }

    const bytes = new Uint8Array(prepared.buffer.data)
    const reply = await runMaskInfer(core, {
      modelPath: job.modelPath,
      normalization: model.normalization,
      width: prepared.buffer.width,
      height: prepared.buffer.height,
      channels: 3,
      data: bytes.buffer,
      inputKey: job.inputKey,
      idleMs: job.idleMs,
    })

    mask = new Float32Array(/** @type {ArrayBuffer} */ (reply.result.data))
    epUsed = String(reply.result.epUsed)
  }

  const resized = await maskAlpha({
    mask,
    width: prepared.buffer.width,
    height: prepared.buffer.height,
    original,
    content: prepared.content,
    kernel: model.kernel,
  })
  const alpha = edgeAlpha(
    resized,
    job.edge === 'hard' ? 'hard' : 'soft',
    Number(job.alphaThreshold),
  )
  const rgba = composeRgba({ rgb: original, alpha })
  const encoded = await encodeRgba(rgba)
  const maskData = await encodeMask(resized, original.width, original.height)
  const bytes = /** @type {ArrayBuffer} */ (
    encoded.data.buffer.slice(
      encoded.data.byteOffset,
      encoded.data.byteOffset + encoded.data.byteLength,
    )
  )
  const maskBytes = /** @type {ArrayBuffer} */ (
    maskData.buffer.slice(maskData.byteOffset, maskData.byteOffset + maskData.byteLength)
  )

  return {
    result: {
      type: 'image',
      id: job.id,
      width: original.width,
      height: original.height,
      ext: 'png',
      hasAlpha: true,
      data: bytes,
      mask: maskBytes,
      epUsed,
    },
    transfer: [bytes, maskBytes],
  }
}

/**
 * A soft center-weighted mask, no model pack needed.
 * @param {DecodedImage} buffer
 * @returns {Float32Array}
 */
function mockMask(buffer) {
  const mask = new Float32Array(buffer.width * buffer.height)
  const cx = buffer.width / 2
  const cy = buffer.height / 2
  const radius = Math.min(cx, cy) * 0.8

  for (let y = 0; y < buffer.height; y += 1) {
    for (let x = 0; x < buffer.width; x += 1) {
      const distance = Math.hypot(x - cx, y - cy)

      mask[y * buffer.width + x] = distance <= radius ? 1 : 0
    }
  }

  return mask
}
