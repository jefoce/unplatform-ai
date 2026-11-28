import 'server-only'

import type { ToolSegmentResult } from '@/core/api/tools'

import { isDemoMode } from '../../config/mock-mode'
import sharp, { sharpQueue } from '../../media/sharp'
import type { ToolSegmentParams } from '../segmenter'
import { resolveSource } from '../source'

export function isSegmentMockMode(): boolean {
  return isDemoMode() || process.env.SEGMENT_MOCK === '1'
}

/**
 * Draws a deterministic circle around the first positive point.
 * E2E and tests run without the model pack.
 */
export async function mockSegmentImage(params: ToolSegmentParams): Promise<ToolSegmentResult> {
  const { source, inputs } = params
  const image = await resolveSource(source, 'Click segmentation')

  const anchor =
    inputs.points.find((point) => {
      return point.label === 1
    }) ?? inputs.points[0]

  const centerX = anchor?.x ?? image.width / 2
  const centerY = anchor?.y ?? image.height / 2
  const radius = Math.max(8, Math.round(Math.min(image.width, image.height) / 4))
  const mask = new Uint8Array(image.width * image.height)

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const dx = x - centerX
      const dy = y - centerY

      if (dx * dx + dy * dy <= radius * radius) {
        mask[y * image.width + x] = 255
      }
    }
  }

  const png = await sharpQueue.run(async () => {
    return sharp(Buffer.from(mask), {
      raw: { width: image.width, height: image.height, channels: 1 },
    })
      .toColourspace('b-w')
      .png()
      .toBuffer()
  })

  return {
    mask: `data:image/png;base64,${png.toString('base64')}`,
    score: 0.99,
  }
}
