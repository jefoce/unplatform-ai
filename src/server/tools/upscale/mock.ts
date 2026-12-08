import 'server-only'

import type { PixelBuffer } from '@/core/tools/tiling/seam'

import { isDemoMode } from '../../config/mock-mode'
import sharp, { sharpQueue } from '../../media/sharp'
import type { RunTileParams, TileExecutor } from './engine'

/**
 * E2E and tests run without a model pack.
 */
export function isUpscaleMockMode(): boolean {
  return isDemoMode() || process.env.UPSCALE_MOCK === '1'
}

// E2E only: the failed card and its retry need a deterministic tool failure.
function isE2eFailure(): boolean {
  return process.env.E2E === '1' && process.env.E2E_TOOL_FAIL === '1'
}

export const mockExecutor: TileExecutor = {
  async runTile(input: PixelBuffer, params: RunTileParams): Promise<PixelBuffer> {
    if (isE2eFailure()) {
      throw new Error('E2E tool failure')
    }

    const width = input.width * params.scale
    const height = input.height * params.scale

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
