import 'server-only'

import type { PixelSize } from '@/core/media/geometry'

import sharp, { sharpQueue } from '../../media/sharp'

/**
 * Reads the pixel size of the raw model result.
 * Falls back to the source size when the bytes carry no size.
 */
export async function modelOutputSize(bytes: Buffer, fallback: PixelSize): Promise<PixelSize> {
  const meta = await sharpQueue.run(() => {
    return sharp(bytes).metadata()
  })

  return { width: meta.width ?? fallback.width, height: meta.height ?? fallback.height }
}
