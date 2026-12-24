import 'server-only'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import { isDemoMode } from '../../config/mock-mode'
import type { CleanUpExecutor } from './engine'

export function isCleanUpMockMode(): boolean {
  return isDemoMode() || process.env.CLEAN_UP_MOCK === '1'
}

/**
 * Fills the masked pixels with one flat color.
 * E2E and tests run without the model pack.
 */
export const mockCleanUpExecutor: CleanUpExecutor = {
  async run({ image, mask }) {
    const data = new Uint8ClampedArray(image.data)

    for (const [index, element] of mask.entries()) {
      if ((element ?? 0) === 0) {
        continue
      }

      data[index * 3] = 244
      data[index * 3 + 1] = 62
      data[index * 3 + 2] = 120
    }

    return { width: image.width, height: image.height, channels: 3, data } satisfies PixelBuffer
  },
}
