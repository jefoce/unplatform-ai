import 'server-only'

import fs from 'node:fs/promises'

import { clamp } from 'lodash-es'

import { GREEN_SCREEN_RGB } from '@/core/constants'
import type { PixelBuffer } from '@/core/tools/tiling/seam'

import { isDemoMode } from '../../config/mock-mode'

/**
 * Video tools copy frames when this is set.
 * No model runs.
 */
export function isVideoToolMockMode(): boolean {
  return isDemoMode() || process.env.VIDEO_TOOL_MOCK === '1'
}

export interface CopyFrameParams {
  source: string
  target: string
}

/**
 * Copies one PNG frame for the engine smoke mock loop.
 */
export async function copyFrame(params: CopyFrameParams): Promise<void> {
  const { source, target } = params

  await fs.copyFile(source, target)
}

/**
 * Composites the fake oval matte over green on raw rgb24 pixels.
 */
export function mockGreenFrameRgb(input: PixelBuffer): Buffer {
  const { width, height } = input
  const [red, green, blue] = GREEN_SCREEN_RGB
  const data = Buffer.alloc(width * height * 3)

  for (let y = 0; y < height; y += 1) {
    const ny = height > 1 ? (y / (height - 1)) * 2 - 1 : 0

    for (let x = 0; x < width; x += 1) {
      const nx = width > 1 ? (x / (width - 1)) * 2 - 1 : 0
      const alpha = clamp(1 - Math.hypot(nx, ny) / 1.2, 0, 1) * 0.7
      const index = (y * width + x) * 3

      data[index] = Math.round((input.data[index] ?? 0) * alpha + red * (1 - alpha))
      data[index + 1] = Math.round((input.data[index + 1] ?? 0) * alpha + green * (1 - alpha))
      data[index + 2] = Math.round((input.data[index + 2] ?? 0) * alpha + blue * (1 - alpha))
    }
  }

  return data
}
