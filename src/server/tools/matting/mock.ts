import 'server-only'

import { clamp } from 'lodash-es'

import { MATTING_DYNAMIC_SIDE_PX } from '@/core/constants'
import { DEFAULT_MATTING_FIT, DEFAULT_MATTING_KERNEL } from '@/core/models/model-constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import { isDemoMode } from '../../config/mock-mode'
import type { MattingExecutor, MattingMask, MattingModelInfo } from './types'

/**
 * Tests and e2e run without the model pack, the runtime or the network.
 */
export function isMattingMockMode(): boolean {
  return isDemoMode() || process.env.MATTING_MOCK === '1'
}

/**
 * Bright, central pixels stay opaque and the border fades out.
 * The same input always produces the same mask.
 */
export function mockMask(input: PixelBuffer): MattingMask {
  const { width, height, channels, data } = input
  const mask = new Float32Array(width * height)

  for (let y = 0; y < height; y += 1) {
    const ny = height > 1 ? (y / (height - 1)) * 2 - 1 : 0

    for (let x = 0; x < width; x += 1) {
      const nx = width > 1 ? (x / (width - 1)) * 2 - 1 : 0
      const index = y * width + x
      const base = index * channels

      const luminance =
        ((data[base] ?? 0) * 0.2126 +
          (data[base + 1] ?? 0) * 0.7152 +
          (data[base + 2] ?? 0) * 0.0722) /
        255

      const radial = clamp(1 - Math.hypot(nx, ny) / 1.2, 0, 1)

      mask[index] = clamp(radial * 0.7 + luminance * 0.3, 0, 1)
    }
  }

  return { width, height, data: mask }
}

const mockModelInfo: MattingModelInfo = {
  width: MATTING_DYNAMIC_SIDE_PX,
  height: MATTING_DYNAMIC_SIDE_PX,
  epUsed: 'mock',
  fit: DEFAULT_MATTING_FIT,
  kernel: DEFAULT_MATTING_KERNEL,
}

export const mockMattingExecutor: MattingExecutor = {
  async modelInfo(): Promise<MattingModelInfo> {
    return mockModelInfo
  },
  async runMask(input: PixelBuffer): Promise<MattingMask> {
    return mockMask(input)
  },
  async runMaskBatch(inputs: PixelBuffer[]): Promise<MattingMask[]> {
    return inputs.map((input) => {
      return mockMask(input)
    })
  },
}
