import 'server-only'

import { isEmpty } from 'lodash-es'

import {
  RESTORE_FACE_DETECT_MAX_SIDE_PX,
  RESTORE_FACE_ERODE_PX,
  RESTORE_FACE_FEATHER_PX,
  RESTORE_FACE_MIN_PX,
  RESTORE_MODEL_SIDE_PX,
} from '@/core/constants'
import { featherMask, shrinkMask } from '@/core/tools/mask/mask-ops'

import {
  applySimilarity,
  FFHQ_TEMPLATE,
  invertSimilarity,
  type Point,
  sampleChannel,
  sampleChannelArea,
  samplingFootprint,
  type Similarity,
  solveSimilarity,
  warpSimilarity,
} from './geometry'
import { cloneRgba, resizeRgba, type RgbaImage } from './image'

interface FaceBox {
  x: number
  y: number
  width: number
  height: number
}

export interface DetectedFace {
  box: FaceBox
  landmarks: Point[]
}

export interface FaceDetector {
  detect: (image: RgbaImage, signal?: AbortSignal) => Promise<DetectedFace[]>
}

export interface FaceGenerator {
  run: (crop: RgbaImage, signal?: AbortSignal) => Promise<RgbaImage>
}

export interface RestoreFacesParams {
  image: RgbaImage
  detector: FaceDetector
  generator: FaceGenerator
  side?: number
  signal?: AbortSignal
}

export interface RestoreFacesResult {
  image: RgbaImage
  faces: DetectedFace[]
}

interface DetectionScale {
  image: RgbaImage
  factor: number
}

function detectionInput(image: RgbaImage): Promise<DetectionScale> {
  const longSide = Math.max(image.width, image.height)

  if (longSide <= RESTORE_FACE_DETECT_MAX_SIDE_PX) {
    return Promise.resolve({ image, factor: 1 })
  }

  const factor = RESTORE_FACE_DETECT_MAX_SIDE_PX / longSide

  return resizeRgba({
    image,
    width: Math.round(image.width * factor),
    height: Math.round(image.height * factor),
  }).then((resized) => {
    return { image: resized, factor }
  })
}

function scaleFace(face: DetectedFace, factor: number): DetectedFace {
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

function isLargeEnough(face: DetectedFace): boolean {
  return face.box.width >= RESTORE_FACE_MIN_PX && face.box.height >= RESTORE_FACE_MIN_PX
}

interface FaceBoxBounds {
  left: number
  top: number
  right: number
  bottom: number
}

interface FaceBoundsParams {
  transform: Similarity
  side: number
  image: RgbaImage
}

function faceBounds(params: FaceBoundsParams): FaceBoxBounds {
  const { transform, side, image } = params

  const corners: Point[] = [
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

interface PasteFaceParams {
  target: RgbaImage
  restored: RgbaImage
  mask: Uint8Array
  inverse: Similarity
  bounds: FaceBoxBounds
}

function pasteFace(params: PasteFaceParams): void {
  const { target, restored, mask, inverse, bounds } = params

  const maskImage = grayToRgba({
    gray: mask,
    width: restored.width,
    height: restored.height,
  })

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

interface GrayParams {
  gray: Uint8Array
  width: number
  height: number
}

function grayToRgba(params: GrayParams): RgbaImage {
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

function faceMask(side: number): Uint8Array {
  const mask = new Uint8Array(side * side).fill(255)
  const shrunk = shrinkMask({ mask, width: side, height: side, px: RESTORE_FACE_ERODE_PX })

  return featherMask({
    mask: shrunk,
    width: side,
    height: side,
    px: RESTORE_FACE_FEATHER_PX,
  })
}

/**
 * Detect, align to the FFHQ template, restore one crop per face and paste
 * each result back through the inverse map under a soft mask.
 */
export async function restoreFaces(params: RestoreFacesParams): Promise<RestoreFacesResult> {
  const { image, detector, generator, side = RESTORE_MODEL_SIDE_PX, signal } = params
  const detection = await detectionInput(image)
  const detected = await detector.detect(detection.image, signal)

  const faces = detected.map((face) => {
    return scaleFace(face, detection.factor)
  })

  if (isEmpty(faces)) {
    return { image: cloneRgba(image), faces }
  }

  const output = cloneRgba(image)
  const mask = faceMask(side)

  for (const face of faces) {
    if (!isLargeEnough(face)) {
      continue
    }

    const transform = solveSimilarity({ source: FFHQ_TEMPLATE, target: face.landmarks })
    const crop = warpSimilarity({ image, width: side, height: side, transform })
    const restored = await generator.run(crop, signal)
    const inverse = invertSimilarity(transform)
    const bounds = faceBounds({ transform, side, image })

    pasteFace({ target: output, restored, mask, inverse, bounds })
  }

  // A restored face result is fully opaque, so the viewer never draws a checker behind it.
  for (let index = 3; index < output.data.length; index += 4) {
    output.data[index] = 255
  }

  return { image: output, faces }
}

/**
 * True when a detector returned no usable face.
 */
export function hasNoFaces(result: RestoreFacesResult): boolean {
  return isEmpty(result.faces)
}
