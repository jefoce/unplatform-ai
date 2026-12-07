// @ts-check
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { decodeRgba, encodeRaw, resizeRaw } from '../onnx/image-decode.mjs'
import { featherMask, shrinkMask } from '../onnx/mask-ops.mjs'
import { axisWeights, blendTiles, planTiles } from '../onnx/tiling.mjs'
import {
  applySimilarity,
  FFHQ_TEMPLATE,
  invertSimilarity,
  sampleChannel,
  sampleChannelArea,
  samplingFootprint,
  solveSimilarity,
  warpSimilarity,
} from './face-geometry.mjs'
import { joinLab, labToRgba, rgbaToLab } from './color-lab.mjs'
import { faceDetectLayout, letterboxImage } from './face-detect-layout.mjs'

/**
 * @typedef {object} RgbaImage
 * @property {number} width
 * @property {number} height
 * @property {Uint8ClampedArray} data
 */

/**
 * @typedef {object} RestoreTunables
 * @property {number} modelSide
 * @property {number} denoiseSide
 * @property {number} denoiseOverlap
 * @property {number} faceDetectSide
 * @property {number} faceDetectMaxSide
 * @property {number} faceMin
 * @property {number} faceErode
 * @property {number} faceFeather
 * @property {number} colorThumb
 * @property {number} colorLevels
 */

/**
 * @typedef {object} RestoreModels
 * @property {string} [faceDetectorPath]
 * @property {string} [faceGeneratorPath]
 * @property {string} [denoiserPath]
 * @property {string} [colorizerPath]
 */

/**
 * @typedef {object} RestoreImageJob
 * @property {number} id
 * @property {'faces'|'denoise'|'colorize'} kind
 * @property {string} sourcePath
 * @property {RestoreModels} models
 * @property {RestoreTunables} tunables
 * @property {number} maxImagePixels
 * @property {boolean} hasAlpha
 * @property {number} [idleMs]
 */

/**
 * @typedef {object} InferReply
 * @property {{ width: number, height: number, data: ArrayBuffer, epUsed?: string }} result
 */

/**
 * @param {{ width: number, height: number, data: ArrayBuffer, epUsed?: string }} result
 * @returns {RgbaImage}
 */
function toRgba(result) {
  const source = new Uint8Array(result.data)
  const data = new Uint8ClampedArray(result.width * result.height * 4)

  for (let index = 0; index < result.width * result.height; index += 1) {
    data[index * 4] = source[index * 3] ?? 0
    data[index * 4 + 1] = source[index * 3 + 1] ?? 0
    data[index * 4 + 2] = source[index * 3 + 2] ?? 0
    data[index * 4 + 3] = 255
  }

  return { width: result.width, height: result.height, data }
}

/**
 * @param {RgbaImage} image
 * @param {number} maxSide
 * @returns {Promise<{ image: RgbaImage, factor: number }>}
 */
async function detectionInput(image, maxSide) {
  const longSide = Math.max(image.width, image.height)

  if (longSide <= maxSide) {
    return { image, factor: 1 }
  }

  const factor = maxSide / longSide
  const resized = await resizeRaw(
    image.data,
    image.width,
    image.height,
    4,
    Math.round(image.width * factor),
    Math.round(image.height * factor),
  )

  return { image: resized, factor }
}

/**
 * @param {{ box: { x: number, y: number, width: number, height: number }, landmarks: { x: number, y: number }[] }} face
 * @param {number} factor
 */
function scaleFace(face, factor) {
  const scale = 1 / factor

  return {
    box: {
      x: face.box.x * scale,
      y: face.box.y * scale,
      width: face.box.width * scale,
      height: face.box.height * scale,
    },
    landmarks: face.landmarks.map((point) => {
      return { x: point.x * scale, y: point.y * scale }
    }),
  }
}

/**
 * @param {{ box: { width: number, height: number } }} face
 * @param {number} minPx
 * @returns {boolean}
 */
function isLargeEnough(face, minPx) {
  return face.box.width >= minPx && face.box.height >= minPx
}

/**
 * @param {{ transform: import('./face-geometry.mjs').Similarity, side: number, image: RgbaImage }} params
 */
function faceBounds(params) {
  const { transform, side, image } = params
  const corners = [
    { x: 0, y: 0 },
    { x: side, y: 0 },
    { x: 0, y: side },
    { x: side, y: side },
  ].map((point) => {
    return applySimilarity(point, transform)
  })
  const xs = corners.map((point) => {
    return point.x
  })
  const ys = corners.map((point) => {
    return point.y
  })

  return {
    left: Math.max(0, Math.floor(Math.min(...xs)) - 1),
    top: Math.max(0, Math.floor(Math.min(...ys)) - 1),
    right: Math.min(image.width, Math.ceil(Math.max(...xs)) + 1),
    bottom: Math.min(image.height, Math.ceil(Math.max(...ys)) + 1),
  }
}

/**
 * @param {{ gray: Uint8Array, width: number, height: number }} params
 * @returns {RgbaImage}
 */
function grayToRgba(params) {
  const { gray, width, height } = params
  const data = new Uint8ClampedArray(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const value = gray[index] ?? 0

    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width, height, data }
}

/**
 * @param {{ target: RgbaImage, restored: RgbaImage, mask: Uint8Array, inverse: import('./face-geometry.mjs').Similarity, bounds: { left: number, top: number, right: number, bottom: number } }} params
 */
function pasteFace(params) {
  const { target, restored, mask, inverse, bounds } = params
  const maskImage = grayToRgba({ gray: mask, width: restored.width, height: restored.height })
  const footprint = samplingFootprint(inverse)

  for (let y = bounds.top; y < bounds.bottom; y += 1) {
    for (let x = bounds.left; x < bounds.right; x += 1) {
      const point = applySimilarity({ x, y }, inverse)

      if (
        point.x < 0 ||
        point.y < 0 ||
        point.x > restored.width - 1 ||
        point.y > restored.height - 1
      ) {
        continue
      }

      const maskValue =
        sampleChannel({ image: maskImage, x: point.x, y: point.y, channel: 0 }) / 255

      if (maskValue <= 0) {
        continue
      }

      const index = (y * target.width + x) * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const source = sampleChannelArea({
          image: restored,
          x: point.x,
          y: point.y,
          channel,
          footprint,
        })
        const current = target.data[index + channel] ?? 0

        target.data[index + channel] = Math.round(source * maskValue + current * (1 - maskValue))
      }
    }
  }
}

/**
 * @param {{ side: number, erode: number, feather: number }} params
 * @returns {Uint8Array}
 */
function faceMask(params) {
  const { side, erode, feather } = params
  const mask = new Uint8Array(side * side).fill(255)
  const shrunk = shrinkMask({ mask, width: side, height: side, px: erode })

  return featherMask({ mask: shrunk, width: side, height: side, px: feather })
}

/**
 * @param {(message: any) => Promise<any>} runInfer
 * @param {string} modelPath
 * @param {RgbaImage} image
 * @param {number} side
 * @returns {Promise<{ box: { x: number, y: number, width: number, height: number }, landmarks: { x: number, y: number }[] }[]>}
 */
export async function detectFaces(runInfer, modelPath, image, side) {
  // YuNet takes only a fixed square. Letterbox it so a 16:9 face keeps its shape.
  const layout = faceDetectLayout(image.width, image.height, side)
  const fitted = await resizeRaw(
    image.data,
    image.width,
    image.height,
    4,
    layout.fitWidth,
    layout.fitHeight,
  )
  const input = letterboxImage(fitted, side, layout)
  const reply = await runInfer({
    kind: 'yunet',
    modelPath,
    width: side,
    height: side,
    data: rgbBytes(input).buffer,
    size: side,
  })
  const data = new Float32Array(reply.result.data)
  const count = Math.round(data[0] ?? 0)
  const scale = { x: image.width / layout.fitWidth, y: image.height / layout.fitHeight }
  const faces = []

  for (let index = 0; index < count; index += 1) {
    const base = 1 + index * 15
    const x1 = data[base] ?? 0
    const y1 = data[base + 1] ?? 0
    const x2 = data[base + 2] ?? 0
    const y2 = data[base + 3] ?? 0
    const landmarks = []

    for (let point = 0; point < 5; point += 1) {
      landmarks.push({
        x: data[base + 5 + point * 2] ?? 0,
        y: data[base + 6 + point * 2] ?? 0,
      })
    }

    faces.push({
      box: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
      landmarks,
    })
  }

  return faces.map((face) => {
    return {
      box: {
        x: (face.box.x - layout.offsetX) * scale.x,
        y: (face.box.y - layout.offsetY) * scale.y,
        width: face.box.width * scale.x,
        height: face.box.height * scale.y,
      },
      landmarks: face.landmarks.map((point) => {
        return {
          x: (point.x - layout.offsetX) * scale.x,
          y: (point.y - layout.offsetY) * scale.y,
        }
      }),
    }
  })
}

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
 * @param {{ image: RgbaImage, rect: { x: number, y: number, width: number, height: number } }} params
 * @returns {RgbaImage}
 */
function cropRgba(params) {
  const { image, rect } = params
  const data = new Uint8ClampedArray(rect.width * rect.height * 4)

  for (let y = 0; y < rect.height; y += 1) {
    const sourceStart = ((rect.y + y) * image.width + rect.x) * 4
    const targetStart = y * rect.width * 4

    data.set(image.data.subarray(sourceStart, sourceStart + rect.width * 4), targetStart)
  }

  return { width: rect.width, height: rect.height, data }
}

/**
 * @param {{ image: RgbaImage, rect: { x: number, y: number, width: number, height: number }, side: number }} params
 * @returns {RgbaImage}
 */
function cropPadded(params) {
  const { image, rect, side } = params
  const data = new Uint8ClampedArray(side * side * 4)

  for (let y = 0; y < side; y += 1) {
    const sourceY = Math.min(rect.y + y, image.height - 1)

    for (let x = 0; x < side; x += 1) {
      const sourceX = Math.min(rect.x + x, image.width - 1)
      const source = (sourceY * image.width + sourceX) * 4
      const target = (y * side + x) * 4

      data[target] = image.data[source] ?? 0
      data[target + 1] = image.data[source + 1] ?? 0
      data[target + 2] = image.data[source + 2] ?? 0
      data[target + 3] = image.data[source + 3] ?? 255
    }
  }

  return { width: side, height: side, data }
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
 * @param {RgbaImage} image
 * @returns {Uint8Array}
 */
function lChannel(image) {
  const lab = rgbaToLab(image)
  const l = new Uint8Array(image.width * image.height)

  for (let index = 0; index < l.length; index += 1) {
    l[index] = lab.data[index * 3] ?? 0
  }

  return l
}

/**
 * @param {Uint8Array} l
 * @returns {Uint8Array}
 */
function grayRgb(l) {
  const data = new Uint8Array(l.length * 3)

  for (const [index, element] of l.entries()) {
    const value = element ?? 0

    data[index * 3] = value
    data[index * 3 + 1] = value
    data[index * 3 + 2] = value
  }

  return data
}

/**
 * @param {{ data: Uint8Array, channels: number, levels: number }} params
 * @returns {boolean}
 */
function isGrayThumbnail(params) {
  const { data, channels, levels } = params

  if (channels < 3 || data.length < channels) {
    return false
  }

  let total = 0
  let pixels = 0

  for (let index = 0; index + channels <= data.length; index += channels) {
    const red = data[index] ?? 0
    const green = data[index + 1] ?? 0
    const blue = data[index + 2] ?? 0

    total += (Math.abs(red - green) + Math.abs(green - blue) + Math.abs(red - blue)) / 3
    pixels += 1
  }

  return pixels > 0 && total / pixels < levels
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
