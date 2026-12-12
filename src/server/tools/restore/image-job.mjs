// @ts-check
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { decodeRgba, encodeRaw, resizeRaw } from '../onnx/image-decode.mjs'
import { axisWeights, blendTiles, planTiles } from '../onnx/tiling.mjs'
import { joinLab, labToRgba } from './color-lab.mjs'
import {
  detectionInput,
  detectFaces,
  faceBounds,
  faceMask,
  isLargeEnough,
  scaleFace,
} from './face-detect.mjs'
import {
  FFHQ_TEMPLATE,
  invertSimilarity,
  solveSimilarity,
  warpSimilarity,
} from './face-geometry.mjs'
import { pasteFace } from './face-paste.mjs'
import {
  cropPadded,
  cropRgba,
  grayRgb,
  isGrayThumbnail,
  lChannel,
  toRgba,
} from './restore-buffers.mjs'

/**
 * @typedef {import('./face-geometry.mjs').RgbaImage} RgbaImage
 */

/**
 * @typedef {import('./restore-types.mjs').RestoreTunables} RestoreTunables
 */

/**
 * @typedef {import('./restore-types.mjs').RestoreModels} RestoreModels
 */

/**
 * @typedef {import('./restore-types.mjs').RestoreImageJob} RestoreImageJob
 */

/**
 * @typedef {import('./restore-types.mjs').InferReply} InferReply
 */

/**
 * @param {(message: any) => Promise<any>} runInfer
 * @param {string} modelPath
 * @param {RgbaImage} crop
 * @returns {Promise<RgbaImage>}
 */
async function generateFace(runInfer, modelPath, crop) {
  const reply = await runInfer({
    kind: 'gfpgan',
    modelPath,
    width: crop.width,
    height: crop.height,
    data: rgbBytes(crop).buffer,
    size: crop.width,
  })

  return toRgba(reply.result)
}

/**
 * @param {{ image: RgbaImage, runInfer: (message: Record<string, unknown>) => Promise<InferReply>, models: RestoreModels, tunables: RestoreTunables, onProgress?: (percent: number) => void }} params
 * @returns {Promise<{ image: RgbaImage, faces: unknown[] }>}
 */
async function restoreFaces(params) {
  const { image, runInfer, models, tunables, onProgress } = params

  if (models.faceDetectorPath === undefined || models.faceGeneratorPath === undefined) {
    throw new Error('The faces engine needs a detector and a generator')
  }

  const detection = await detectionInput(image, tunables.faceDetectMaxSide)
  const detected = await detectFaces(
    runInfer,
    models.faceDetectorPath,
    detection.image,
    tunables.faceDetectSide,
  )
  const faces = detected.map((face) => {
    return scaleFace(face, detection.factor)
  })

  if (faces.length === 0) {
    return { image: { ...image, data: new Uint8ClampedArray(image.data) }, faces }
  }

  const output = { ...image, data: new Uint8ClampedArray(image.data) }
  const mask = faceMask({
    side: tunables.modelSide,
    erode: tunables.faceErode,
    feather: tunables.faceFeather,
  })
  const eligible = faces.filter((face) => isLargeEnough(face, tunables.faceMin))
  let doneFaces = 0

  for (const face of eligible) {
    const transform = solveSimilarity({ source: FFHQ_TEMPLATE, target: face.landmarks })
    const crop = warpSimilarity({
      image,
      width: tunables.modelSide,
      height: tunables.modelSide,
      transform,
    })
    const restored = await generateFace(runInfer, models.faceGeneratorPath, crop)
    const inverse = invertSimilarity(transform)
    const bounds = faceBounds({ transform, side: tunables.modelSide, image })

    pasteFace({ target: output, restored, mask, inverse, bounds })

    doneFaces += 1
    onProgress?.(Math.round((doneFaces / eligible.length) * 100))
  }

  // A restored face result is fully opaque, so the viewer never draws a checker behind it.
  for (let index = 3; index < output.data.length; index += 4) {
    output.data[index] = 255
  }

  return { image: output, faces }
}

/**
 * @param {{ image: RgbaImage, runInfer: (message: Record<string, unknown>) => Promise<InferReply>, models: RestoreModels, tunables: RestoreTunables, onProgress?: (percent: number) => void }} params
 * @returns {Promise<RgbaImage & { epUsed?: string }>}
 */
async function denoiseImage(params) {
  const { image, runInfer, models, tunables, onProgress } = params

  if (models.denoiserPath === undefined) {
    throw new Error('The denoise engine needs an executor')
  }

  const plan = planTiles({
    width: image.width,
    height: image.height,
    scale: 1,
    tileSize: tunables.denoiseSide,
    overlap: tunables.denoiseOverlap,
  })
  const tiles = /** @type {import('../onnx/tiling.mjs').WeightedTile[]} */ ([])
  const totalTiles = plan.tiles.length
  let epUsed
  let doneTiles = 0

  for (const tile of plan.tiles) {
    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (column === undefined || row === undefined) {
      throw new Error('Tile plan index out of range')
    }

    const input = cropPadded({ image, rect: tile.source, side: tunables.denoiseSide })
    const reply = await runInfer({
      kind: 'nafnet',
      modelPath: models.denoiserPath,
      width: input.width,
      height: input.height,
      data: rgbBytes(input).buffer,
      size: tunables.denoiseSide,
    })

    epUsed = reply.result.epUsed
    const restored = toRgba(reply.result)

    for (let index = 0; index < input.width * input.height; index += 1) {
      restored.data[index * 4 + 3] = input.data[index * 4 + 3] ?? 255
    }

    const valid = cropRgba({
      image: restored,
      rect: { x: 0, y: 0, width: tile.source.width, height: tile.source.height },
    })

    tiles.push({
      buffer: { ...valid, channels: 4 },
      dest: tile.dest,
      weightsX: axisWeights(column, 1),
      weightsY: axisWeights(row, 1),
    })

    doneTiles += 1
    onProgress?.(Math.round((doneTiles / totalTiles) * 100))
  }

  const blended = blendTiles({
    width: plan.sourceWidth,
    height: plan.sourceHeight,
    channels: 4,
    tiles,
  })

  return {
    width: blended.width,
    height: blended.height,
    data: new Uint8ClampedArray(blended.data),
    epUsed,
  }
}

/**
 * @param {{ image: RgbaImage, runInfer: (message: Record<string, unknown>) => Promise<InferReply>, models: RestoreModels, tunables: RestoreTunables }} params
 * @returns {Promise<{ image: RgbaImage, isGray: boolean, epUsed?: string }>}
 */
async function colorizeImage(params) {
  const { image, runInfer, models, tunables } = params

  if (models.colorizerPath === undefined) {
    throw new Error('The colorize engine needs an executor')
  }

  const thumb = await resizeRaw(
    image.data,
    image.width,
    image.height,
    4,
    tunables.colorThumb,
    tunables.colorThumb,
  )
  const isGray = isGrayThumbnail({
    data: new Uint8Array(thumb.data),
    channels: 4,
    levels: tunables.colorLevels,
  })

  if (!isGray) {
    return { image, isGray }
  }

  const l = lChannel(image)
  const gray = await resizeRaw(
    grayRgb(l),
    image.width,
    image.height,
    3,
    tunables.modelSide,
    tunables.modelSide,
  )
  const reply = await runInfer({
    kind: 'ddcolor',
    modelPath: models.colorizerPath,
    width: tunables.modelSide,
    height: tunables.modelSide,
    data: rgbBytes(gray).buffer,
    size: tunables.modelSide,
  })
  const predicted = {
    width: reply.result.width,
    height: reply.result.height,
    data: new Uint8Array(reply.result.data),
  }
  const ab = await resizeRaw(
    predicted.data,
    predicted.width,
    predicted.height,
    2,
    image.width,
    image.height,
  )
  const joined = labToRgba(
    joinLab({ width: image.width, height: image.height, l, ab: new Uint8Array(ab.data) }),
  )

  return { image: joined, isGray, epUsed: reply.result.epUsed }
}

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
    isNoFaces = reply.faces.length === 0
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
