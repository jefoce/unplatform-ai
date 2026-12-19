import 'server-only'

import { open } from 'node:fs/promises'

import { isDemoMode } from '../../config/mock-mode'
import sharp from '../../media/sharp'
import type { DepthMap, RgbaImage } from './engine'
import type { DepthExecutor } from './session'

export function isBlurMockMode(): boolean {
  return isDemoMode() || process.env.BLUR_MOCK === '1'
}

const SUBJECT_CENTER_X = 0.53
const SUBJECT_CENTER_Y = 0.46
const SUBJECT_RADIUS_X = 0.24
const SUBJECT_RADIUS_Y = 0.44
const SUBJECT_DEPTH = 0.9
const BACKGROUND_NEAR = 0.5
const BACKGROUND_FAR = 0.1

function mockDepth(image: RgbaImage): DepthMap {
  const { width, height } = image
  const data = new Float32Array(width * height)
  const span = Math.max(1, width - 1)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const unitX = (x + 0.5) / width
      const unitY = (y + 0.5) / height
      const dx = (unitX - SUBJECT_CENTER_X) / SUBJECT_RADIUS_X
      const dy = (unitY - SUBJECT_CENTER_Y) / SUBJECT_RADIUS_Y
      const isSubject = dx * dx + dy * dy <= 1

      // Depth Anything reports inverse depth, so near is high. A near subject
      // plateau keeps Auto focus on the subject. The background stays farther
      // than the focus falloff while keeping the left-near, right-far ramp.
      const background = BACKGROUND_NEAR + (BACKGROUND_FAR - BACKGROUND_NEAR) * (x / span)
      const depth = isSubject ? SUBJECT_DEPTH : background

      data[y * width + x] = depth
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
