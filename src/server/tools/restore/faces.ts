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

import { faceBounds, isLargeEnough, scaleFace } from './face-box.mjs'
import {
  FFHQ_TEMPLATE,
  invertSimilarity,
  type Point,
  solveSimilarity,
  warpSimilarity,
} from './face-geometry.mjs'
import { pasteFace } from './face-paste.mjs'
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
    if (!isLargeEnough(face, RESTORE_FACE_MIN_PX)) {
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
