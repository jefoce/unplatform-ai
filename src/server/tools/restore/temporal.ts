import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import {
  RESTORE_SCENE_CUT_LUMA,
  RESTORE_SCENE_CUT_SIDE_PX,
  RESTORE_TEMPORAL_ALPHA,
} from '@/core/tools/restore'

import type { DetectedFace } from './faces'
import type { RgbaImage } from './image'

/**
 * Downsampled luma of one frame. Neighbouring frames differ little, a cut does not.
 */
export function lumaSampleOf(image: RgbaImage, side: number): Float32Array {
  const data = new Float32Array(side * side)

  for (let gy = 0; gy < side; gy += 1) {
    const y = Math.min(image.height - 1, Math.floor(((gy + 0.5) * image.height) / side))

    for (let gx = 0; gx < side; gx += 1) {
      const x = Math.min(image.width - 1, Math.floor(((gx + 0.5) * image.width) / side))
      const index = (y * image.width + x) * 4

      data[gy * side + gx] =
        ((image.data[index] ?? 0) + (image.data[index + 1] ?? 0) + (image.data[index + 2] ?? 0)) / 3
    }
  }

  return data
}

/**
 * Mean absolute luma difference between two samples of the same size.
 */
export function sceneDistance(previous: Float32Array, current: Float32Array): number {
  if (previous.length !== current.length || isEmpty(current)) {
    return Number.POSITIVE_INFINITY
  }

  let total = 0

  for (const [index, value] of current.entries()) {
    total += Math.abs(value - (previous[index] ?? 0))
  }

  return total / current.length
}

export interface BlendAbParams {
  previous: Float32Array
  current: Float32Array
  alpha: number
}

/**
 * EMA of one ab plane towards the newest prediction.
 */
export function blendAb(params: BlendAbParams): Float32Array {
  const { previous, current, alpha } = params

  if (previous.length !== current.length) {
    return current
  }

  const blended = new Float32Array(current.length)

  for (const [index, to] of current.entries()) {
    const from = previous[index] ?? 0

    blended[index] = from + (to - from) * alpha
  }

  return blended
}

function nearestFace(previous: DetectedFace[], face: DetectedFace): DetectedFace | null {
  const centerX = face.box.x + face.box.width / 2
  const centerY = face.box.y + face.box.height / 2
  let best: DetectedFace | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const candidate of previous) {
    const candidateX = candidate.box.x + candidate.box.width / 2
    const candidateY = candidate.box.y + candidate.box.height / 2
    const distance = Math.hypot(candidateX - centerX, candidateY - centerY)

    const reach = Math.max(
      candidate.box.width,
      candidate.box.height,
      face.box.width,
      face.box.height,
    )

    if (distance <= reach && distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }

  return best
}

interface BlendFaceParams {
  previous: DetectedFace
  face: DetectedFace
  alpha: number
}

function blendFace(params: BlendFaceParams): DetectedFace {
  const { previous, face, alpha } = params

  return {
    box: {
      x: previous.box.x + (face.box.x - previous.box.x) * alpha,
      y: previous.box.y + (face.box.y - previous.box.y) * alpha,
      width: previous.box.width + (face.box.width - previous.box.width) * alpha,
      height: previous.box.height + (face.box.height - previous.box.height) * alpha,
    },
    landmarks: face.landmarks.map((point, index) => {
      const prior = previous.landmarks[index]

      if (isNil(prior)) {
        return point
      }

      return {
        x: prior.x + (point.x - prior.x) * alpha,
        y: prior.y + (point.y - prior.y) * alpha,
      }
    }),
  }
}

export interface BlendFacesParams {
  previous: DetectedFace[]
  current: DetectedFace[]
  alpha: number
}

/**
 * Pulls each face towards the closest face of the previous frame so boxes and
 * landmarks do not jitter.
 */
export function blendFaces(params: BlendFacesParams): DetectedFace[] {
  const { previous, current, alpha } = params

  return current.map((face) => {
    const match = nearestFace(previous, face)

    if (isNil(match)) {
      return face
    }

    return blendFace({ previous: match, face, alpha })
  })
}

export interface TemporalSmoother {
  // Records the frame luma and returns true when a cut dropped the smoothing state.
  sceneCutOf: (image: RgbaImage) => boolean
  smoothAb: (current: Float32Array) => Float32Array
  smoothFaces: (current: DetectedFace[]) => DetectedFace[]
}

/**
 * Holds the previous frame state for one video Restore run.
 */
export function createTemporalSmoother(): TemporalSmoother {
  let previousLuma: Float32Array | null = null
  let previousAb: Float32Array | null = null
  let previousFaces: DetectedFace[] | null = null

  function reset(): void {
    previousAb = null
    previousFaces = null
  }

  function sceneCutOf(image: RgbaImage): boolean {
    const current = lumaSampleOf(image, RESTORE_SCENE_CUT_SIDE_PX)

    if (isNil(previousLuma)) {
      previousLuma = current

      return false
    }

    const isCut = sceneDistance(previousLuma, current) >= RESTORE_SCENE_CUT_LUMA

    previousLuma = current

    if (isCut) {
      reset()
    }

    return isCut
  }

  function smoothAb(current: Float32Array): Float32Array {
    if (isNil(previousAb) || previousAb.length !== current.length) {
      previousAb = current

      return current
    }

    const blended = blendAb({ previous: previousAb, current, alpha: RESTORE_TEMPORAL_ALPHA })

    previousAb = blended

    return blended
  }

  function smoothFaces(current: DetectedFace[]): DetectedFace[] {
    if (isNil(previousFaces) || isEmpty(current)) {
      previousFaces = current

      return current
    }

    const blended = blendFaces({ previous: previousFaces, current, alpha: RESTORE_TEMPORAL_ALPHA })

    previousFaces = blended

    return blended
  }

  return { sceneCutOf, smoothAb, smoothFaces }
}
