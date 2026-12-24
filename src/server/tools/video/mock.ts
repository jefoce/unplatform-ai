import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { clamp, isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS, GREEN_SCREEN_RGB } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { PixelSize } from '@/core/media/geometry'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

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

interface MockClipParams extends PixelSize {
  durationSec: number
  fps: number
  container: string
}

interface EncodeMockClipParams extends MockClipParams {
  prefix: string
  source: string
  hasAudio?: boolean
}

function mockClipDir(): string {
  const configured = process.env.E2E_TMPDIR?.trim()

  if (isNonEmptyString(configured)) {
    return configured
  }

  return path.join(os.tmpdir(), 'unplatform-ai-video-mock')
}

function greenScreenLavfiColor(): string {
  const hex = GREEN_SCREEN_RGB.map((value) => {
    return value.toString(16).padStart(2, '0')
  }).join('')

  return `0x${hex}`
}

/**
 * Encodes one synthetic clip and caches it per prefix, size, duration, fps and
 * container. A mock run must not process every source frame.
 */
async function encodeMockClip(params: EncodeMockClipParams): Promise<string> {
  const { prefix, source, width, height, durationSec, fps, container } = params
  const { hasAudio = true } = params
  const dir = mockClipDir()
  const audioSuffix = hasAudio ? '' : '-noaudio'
  const name = `${prefix}-${width}x${height}-${durationSec}-${fps}fps${audioSuffix}.${container}`
  const file = path.join(dir, name)

  const stats = await fs.stat(file).catch(() => {
    return null
  })

  if (!isNil(stats) && stats.size > 0) {
    return file
  }

  await fs.mkdir(dir, { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp.${container}`

  const args = ['-f', 'lavfi', '-i', source]

  if (hasAudio) {
    args.push('-f', 'lavfi', '-i', 'sine=frequency=440', '-shortest')
  }

  args.push('-t', String(durationSec), '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-y', temp)

  await runFfmpeg({ args, timeoutMs: FFMPEG_TIMEOUTS.mock })

  await renameOrKeepExisting(temp, file)

  return file
}

/**
 * Encodes one synthetic clip at the upscale target size.
 */
export async function mockUpscaleClip(params: MockClipParams): Promise<string> {
  const { width, height, durationSec, fps, container } = params

  return encodeMockClip({
    prefix: 'upscale',
    source: `testsrc2=size=${width}x${height}:rate=${fps}`,
    width,
    height,
    durationSec,
    fps,
    container,
  })
}

/**
 * Encodes one green clip at the source size.
 */
export async function mockMattingClip(params: MockClipParams): Promise<string> {
  const { width, height, durationSec, fps, container } = params

  return encodeMockClip({
    prefix: 'matting',
    source: `color=c=${greenScreenLavfiColor()}:size=${width}x${height}:rate=${fps}`,
    width,
    height,
    durationSec,
    fps,
    container,
  })
}

/**
 * Encodes one flat gray clip at the source size.
 */
export async function mockDepthClip(params: MockClipParams): Promise<string> {
  const { width, height, durationSec, fps, container } = params

  return encodeMockClip({
    prefix: 'depth',
    source: `color=c=gray:size=${width}x${height}:rate=${fps}`,
    width,
    height,
    durationSec,
    fps,
    container,
    hasAudio: false,
  })
}

/**
 * Encodes one colourful clip with audio at the source size.
 */
export async function mockRestoreClip(params: MockClipParams): Promise<string> {
  const { width, height, durationSec, fps, container } = params

  return encodeMockClip({
    prefix: 'restore',
    source: `testsrc2=size=${width}x${height}:rate=${fps}`,
    width,
    height,
    durationSec,
    fps,
    container,
  })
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
