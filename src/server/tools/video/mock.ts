import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { clamp, isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS, GREEN_SCREEN_RGB } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { PixelSize } from '@/core/media/geometry'
import type { PixelBuffer } from '@/core/tools/tiling/seam'

import { isDemoMode } from '../../config/mock-mode'
import { renameOrKeepExisting } from '../../fs/atomic-file'
import { runFfmpeg } from '../../media/ffmpeg'

/**
 * Video tools copy frames when this is set.
 * No model runs.
 */
export function isVideoToolMockMode(): boolean {
  return isDemoMode() || process.env.VIDEO_TOOL_MOCK === '1'
}

interface MockUpscaleClipParams extends PixelSize {
  durationSec: number
  fps: number
  container: string
}

function mockClipDir(): string {
  const configured = process.env.E2E_TMPDIR?.trim()

  if (isNonEmptyString(configured)) {
    return configured
  }

  return path.join(os.tmpdir(), 'unplatform-ai-video-mock')
}

/**
 * Encodes one synthetic clip at the upscale target size and caches it per
 * size, duration, fps and container. A mock run must not resize every frame.
 */
export async function mockUpscaleClip(params: MockUpscaleClipParams): Promise<string> {
  const { width, height, durationSec, fps, container } = params
  const dir = mockClipDir()
  const file = path.join(dir, `upscale-${width}x${height}-${durationSec}-${fps}fps.${container}`)

  const stats = await fs.stat(file).catch(() => {
    return null
  })

  if (!isNil(stats) && stats.size > 0) {
    return file
  }

  await fs.mkdir(dir, { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp.${container}`

  await runFfmpeg({
    args: [
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=${width}x${height}:rate=${fps}`,
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440',
      '-t',
      String(durationSec),
      '-shortest',
      '-pix_fmt',
      'yuv420p',
      '-preset',
      'ultrafast',
      '-y',
      temp,
    ],
    timeoutMs: FFMPEG_TIMEOUTS.mock,
  })

  await renameOrKeepExisting(temp, file)

  return file
}

export interface CopyFrameParams {
  source: string
  target: string
}

/**
 * Copies one PNG frame for the engine smoke mock loop.
 */
export async function copyFrame(params: CopyFrameParams): Promise<void> {
  const { source, target } = params

  await fs.copyFile(source, target)
}

/**
 * Composites the fake oval matte over green on raw rgb24 pixels.
 */
export function mockGreenFrameRgb(input: PixelBuffer): Buffer {
  const { width, height } = input
  const [red, green, blue] = GREEN_SCREEN_RGB
  const data = Buffer.alloc(width * height * 3)

  for (let y = 0; y < height; y += 1) {
    const ny = height > 1 ? (y / (height - 1)) * 2 - 1 : 0

    for (let x = 0; x < width; x += 1) {
      const nx = width > 1 ? (x / (width - 1)) * 2 - 1 : 0
      const alpha = clamp(1 - Math.hypot(nx, ny) / 1.2, 0, 1) * 0.7
      const index = (y * width + x) * 3

      data[index] = Math.round((input.data[index] ?? 0) * alpha + red * (1 - alpha))
      data[index + 1] = Math.round((input.data[index + 1] ?? 0) * alpha + green * (1 - alpha))
      data[index + 2] = Math.round((input.data[index + 2] ?? 0) * alpha + blue * (1 - alpha))
    }
  }

  return data
}
