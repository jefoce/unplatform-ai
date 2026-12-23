// @ts-check
import { isEmpty } from 'lodash-es'

import { decodeRgba, encodeRaw } from '../onnx/image-decode.mjs'
import { colorizeImage, denoiseImage, restoreFaces } from './image-pipelines.mjs'

/**
 * @typedef {import('./restore-types.mjs').RestoreImageJob} RestoreImageJob
 */

/**
 * @param {import('../onnx/worker-core.mjs').WorkerCore | null} core
 * @param {RestoreImageJob} job
 * @param {(message: any) => Promise<any>} runInfer
 * @returns {Promise<{ result: { type: string, id: number, width: number, height: number, data: ArrayBuffer, mask?: ArrayBuffer, ext?: string, hasAlpha?: boolean, epUsed?: string, isNoFaces?: boolean, isGray?: boolean }, transfer: ArrayBuffer[] }>}
 */
export async function runRestoreImageJob(core, job, runInfer) {
  const image = await decodeRgba(job.sourcePath, job.maxImagePixels, false)
  let restored = image
  let epUsed
  let isNoFaces = false
  let isGray = true

  /**
   * @param {number} percent
   */
  const onProgress = (percent) => {
    if (core !== null) {
      core.progress(job.id, percent)
    }
  }

  if (job.kind === 'faces') {
    const reply = await restoreFaces({
      image,
      runInfer,
      models: job.models,
      tunables: job.tunables,
      onProgress,
    })
    restored = reply.image
    isNoFaces = isEmpty(reply.faces)
  }

  if (job.kind === 'denoise') {
    const reply = await denoiseImage({
      image,
      runInfer,
      models: job.models,
      tunables: job.tunables,
      onProgress,
    })
    restored = reply
    epUsed = reply.epUsed
  }

  if (job.kind === 'colorize') {
    const reply = await colorizeImage({
      image,
      runInfer,
      models: job.models,
      tunables: job.tunables,
    })
    restored = reply.image
    isGray = reply.isGray
    epUsed = reply.epUsed
  }

  // Colorize predicts colour only, so the source keeps its transparency.
  if (job.kind === 'colorize' && job.hasAlpha) {
    const length = Math.min(restored.data.length, image.data.length)

    for (let index = 3; index < length; index += 4) {
      restored.data[index] = image.data[index] ?? 255
    }
  }

  // A restored face is an opaque edit, so it never keeps a source alpha channel.
  const hasAlpha = job.kind === 'faces' ? false : job.hasAlpha
  const encoded = await encodeRaw(
    restored.data,
    restored.width,
    restored.height,
    4,
    hasAlpha ? 'png' : 'jpeg',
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
      width: restored.width,
      height: restored.height,
      ext: encoded.ext,
      hasAlpha,
      data: bytes,
      epUsed,
      isNoFaces,
      isGray,
    },
    transfer: [bytes],
  }
}
