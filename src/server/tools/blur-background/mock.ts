import 'server-only'

import { isDemoMode } from '../../config/mock-mode'
import type { DepthMap, RgbaImage } from './engine'
import type { DepthExecutor } from './session'

export function isBlurMockMode(): boolean {
  return isDemoMode() || process.env.BLUR_MOCK === '1'
}

function mockDepth(image: RgbaImage): DepthMap {
  const { width, height } = image
  const data = new Float32Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const isFar = x >= width / 2

      // Depth Anything reports inverse depth, so near is high. Left near,
      // right far, the far half blurs.
      data[y * width + x] = 0.9

      if (isFar) {
        data[y * width + x] = 0.1
      }
    }
  }

  return { data, width, height }
}

/**
 * A flat synthetic depth map, no model pack needed.
 */
export const mockDepthExecutor: DepthExecutor = {
  async run(image) {
    return mockDepth(image)
  },
}
