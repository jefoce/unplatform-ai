import 'server-only'

import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'

import { isDemoMode } from '../../config/mock-mode'
import sharp, { sharpQueue } from '../../media/sharp'
import type { TileExecutor } from './engine'

/**
 * E2E and tests run without a model pack.
 */
export function isUpscaleMockMode(): boolean {
  return isDemoMode() || process.env.UPSCALE_MOCK === '1'
}

export const mockExecutor: TileExecutor = {
  async runTile(input: PixelBuffer, scale: UpscaleScale): Promise<PixelBuffer> {
    const width = input.width * scale
    const height = input.height * scale

    const decoded = await sharpQueue.run(async () => {
      return sharp(input.data, {
        raw: { width: input.width, height: input.height, channels: input.channels },
      })
        .resize(width, height, { kernel: 'cubic' })
        .raw()
        .toBuffer({ resolveWithObject: true })
    })

    return {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: input.channels,
      data: new Uint8ClampedArray(decoded.data),
    }
  },
}
