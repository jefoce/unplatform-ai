// @ts-check
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { decodeRgba, encodeRaw, readMetadata, toArrayBuffer } from '../onnx/image-decode.mjs'
import { blurPixels, normalizeDepth, orientDepth } from './render.mjs'

/**
 * @param {{ model: any }} params
 * @returns {Promise<{ width: number, height: number, data: Float32Array, epUsed?: string }>}
 */
async function runDepth(params) {
  const { model } = params
  const rgb = rgbBytes(model.image)
  const reply = await model.depthInfer({
    kind: 'depth',
    modelPath: model.modelPath,
    width: model.imageWidth,
    height: model.imageHeight,
    data: rgb.buffer,
    size: model.size,
    multipleOf: model.multipleOf,
    resample: model.resample,
    mean: model.mean,
    std: model.std,
  })

  return {
    data: orientDepth(normalizeDepth(new Float32Array(reply.result.data)), model.depthMode),
    width: Number(reply.result.width),
    height: Number(reply.result.height),
    epUsed: reply.result.epUsed,
  }
}

/**
 * @param {{ maskBuffer: ArrayBuffer, width: number, height: number, maxImagePixels: number }} params
 * @returns {Promise<{ data: Float32Array, width: number, height: number }>}
 */
async function decodeSubjectMask(params) {
  const { maskBuffer, width, height, maxImagePixels } = params
  const decoded = await decodeRgba(maskBuffer, maxImagePixels, false)
  const data = new Float32Array(width * height)
  const scaleX = decoded.width / width
  const scaleY = decoded.height / height

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(decoded.width - 1, Math.floor((x + 0.5) * scaleX))
      const sourceY = Math.min(decoded.height - 1, Math.floor((y + 0.5) * scaleY))
      const index = (sourceY * decoded.width + sourceX) * 4

      data[y * width + x] = (decoded.data[index] ?? 0) >= 128 ? 1 : 0
    }
  }

  return { data, width, height }
}

/**
 * @param {any} _core
 * @param {any} job
 * @param {(message: any) => Promise<any>} depthInfer
 * @returns {Promise<{ result: { type: string, id: number, width: number, height: number, data: ArrayBuffer, ext?: string, hasAlpha?: boolean, epUsed?: string }, transfer: ArrayBuffer[] }>}
 */
export async function runBlurImageJob(_core, job, depthInfer) {
  const image = await decodeRgba(job.sourcePath ?? job.sourceData, job.maxImagePixels)
  const metadata = await readMetadata(job.sourcePath ?? job.sourceData, job.maxImagePixels)
  const depth = await runDepth({
    model: {
      ...job.depth,
      image,
      imageWidth: image.width,
      imageHeight: image.height,
      maxSide: job.previewMaxSide,
      depthInfer,
    },
  })

  let subject

  if (job.subjectMask !== undefined) {
    subject = await decodeSubjectMask({
      maskBuffer: job.subjectMask,
      width: image.width,
      height: image.height,
      maxImagePixels: job.maxImagePixels,
    })
  }

  const pixels = await blurPixels(
    { data: Buffer.from(image.data), width: image.width, height: image.height },
    depth,
    job.strength,
    subject,
    job.focus,
  )
  const format = metadata.format === 'png' ? 'png' : metadata.format === 'webp' ? 'webp' : 'jpeg'
  const encoded = await encodeRaw(
    new Uint8ClampedArray(pixels),
    image.width,
    image.height,
    4,
    format,
  )
  const bytes = /** @type {ArrayBuffer} */ (toArrayBuffer(new Uint8Array(encoded.data)))

  return {
    result: {
      type: 'image',
      id: job.id,
      width: image.width,
      height: image.height,
      ext: encoded.ext,
      hasAlpha: metadata.hasAlpha,
      data: bytes,
      epUsed: depth.epUsed,
    },
    transfer: [bytes],
  }
}
