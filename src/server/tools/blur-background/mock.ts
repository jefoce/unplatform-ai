import 'server-only'

import { open } from 'node:fs/promises'

import { isDemoMode } from '../../config/mock-mode'
import sharp from '../../media/sharp'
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
  async runScratch(scratch) {
    const { data, width, height, path, index } = scratch
    const map = mockDepth({ data, width, height })
    const bytes = Buffer.from(map.data.buffer, map.data.byteOffset, map.data.byteLength)
    const handle = await open(path, 'r+')

    try {
      await handle.write(bytes, 0, bytes.length, index * bytes.length)
    } finally {
      await handle.close()
    }

    return { width, height, min: 0.1, max: 0.9 }
  },
  async runImage(params) {
    const { sourcePath, maxImagePixels, isNearDark } = params
    const metadata = await sharp(sourcePath, { limitInputPixels: maxImagePixels }).metadata()
    const width = metadata.width ?? 1
    const height = metadata.height ?? 1
    const map = mockDepth({ data: Buffer.alloc(0), width, height })
    const bytes = Buffer.alloc(width * height)

    for (const [index, value] of map.data.entries()) {
      const normalized = Math.max(0, Math.min(1, (value - 0.1) / 0.8))
      const oriented = isNearDark ? 1 - normalized : normalized

      bytes[index] = Math.round(oriented * 255)
    }

    const png = await sharp(bytes, { raw: { width, height, channels: 1 } })
      .toColourspace('b-w')
      .png()
      .toBuffer()

    return {
      width,
      height,
      data: png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
    }
  },
}
