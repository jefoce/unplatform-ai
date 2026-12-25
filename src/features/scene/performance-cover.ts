import { beatFace, beatPose, type Performance } from '@/core/scene/performances'
import { STANDING } from '@/core/scene/pose-builder'

import type { PictureSource } from './thumbnails'

/** The most telling beat, head turn included. */
export function performanceCover(performance: Performance): PictureSource | null {
  const beat = performance.beats[performance.cover]

  if (!beat) {
    return null
  }

  return { kind: 'face', weights: beatFace(beat), pose: beatPose(STANDING, beat) }
}
