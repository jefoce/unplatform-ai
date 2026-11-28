import 'server-only'

import fs from 'node:fs/promises'

import { clamp } from 'lodash-es'

import { GREEN_SCREEN_RGB } from '@/core/constants'

import { isDemoMode } from '../../config/mock-mode'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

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

export async function copyFrame(params: CopyFrameParams): Promise<void> {
  const { source, target } = params

  await fs.copyFile(source, target)
}

interface GreenFrameParams {
  source: string
  target: string
}

/**
 * Composites a fake oval matte over green without a model.
 * The center stays, the border turns green.
 */
export async function writeMockGreenFrame(params: GreenFrameParams): Promise<void> {
  const { source, target } = params
  const [red, green, blue] = GREEN_SCREEN_RGB

  await sharpQueue.run(async () => {
    const { data, info } = await sharp(source, SHARP_INPUT_OPTIONS)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    for (let y = 0; y < info.height; y += 1) {
      const ny = info.height > 1 ? (y / (info.height - 1)) * 2 - 1 : 0

      for (let x = 0; x < info.width; x += 1) {
        const nx = info.width > 1 ? (x / (info.width - 1)) * 2 - 1 : 0
        const alpha = clamp(1 - Math.hypot(nx, ny) / 1.2, 0, 1) * 0.7
        const index = (y * info.width + x) * 3

        data[index] = Math.round((data[index] ?? 0) * alpha + red * (1 - alpha))
        data[index + 1] = Math.round((data[index + 1] ?? 0) * alpha + green * (1 - alpha))
        data[index + 2] = Math.round((data[index + 2] ?? 0) * alpha + blue * (1 - alpha))
      }
    }

    const frame = sharp(data, {
      raw: { width: info.width, height: info.height, channels: 3 },
    }).png()

    await frame.toFile(target)
  })
}
