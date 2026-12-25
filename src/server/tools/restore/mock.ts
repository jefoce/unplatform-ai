import 'server-only'

import { isDemoMode } from '../../config/mock-mode'
import type { DenoiseExecutor } from './denoise'
import { FFHQ_TEMPLATE, type Point } from './face-geometry.mjs'
import { type DetectedFace, type FaceDetector, type FaceGenerator } from './faces'
import type { ColorizeExecutor } from './image'

export function isRestoreMockMode(): boolean {
  return isDemoMode() || process.env.RESTORE_MOCK === '1'
}

function mockFace(width: number, height: number): DetectedFace {
  const scale = (Math.min(width, height) * 0.6) / 512
  const offsetX = width / 2 - 256 * scale
  const offsetY = height / 2 - 300 * scale

  const landmarks: Point[] = FFHQ_TEMPLATE.map((point) => {
    return { x: point.x * scale + offsetX, y: point.y * scale + offsetY }
  })

  return {
    box: {
      x: 160 * scale + offsetX,
      y: 180 * scale + offsetY,
      width: 190 * scale,
      height: 220 * scale,
    },
    landmarks,
  }
}

export const mockRestoreDetector: FaceDetector = {
  async detect(image) {
    return [mockFace(image.width, image.height)]
  },
}

export const mockFaceGenerator: FaceGenerator = {
  async run(crop) {
    return crop
  },
}

export const mockDenoiseExecutor: DenoiseExecutor = {
  async runTile(input) {
    return input
  },
}

// Neutral ab in Lab units, so a mock colorize keeps the gray image unchanged.
export const mockColorizeExecutor: ColorizeExecutor = {
  async run(gray) {
    return {
      width: gray.width,
      height: gray.height,
      data: new Float32Array(gray.width * gray.height * 2),
    }
  },
}
