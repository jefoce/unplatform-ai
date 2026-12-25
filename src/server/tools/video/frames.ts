import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { VIDEO_TOOL_MAX_FRAMES } from '@/core/constants'
import type { PixelSize } from '@/core/media/geometry'

import { captureStderr, type MediaProbe, probeMedia } from '../../media/ffmpeg'
import { isHdrLine, type VideoColor, videoColorOf } from './color'

const FRAME_PREFIX = 'frame-'

const FRAME_SUFFIX = '.png'

const MAX_FRAME_LENGTH = 6

interface StreamFacts {
  videoLine: string
  fps: number | null
  baseFps: number | null
  hasAudio: boolean
  audioCodec: string | null
  hasAlpha: boolean
}

export interface VideoInfo {
  durationSec: number
  width: number
  height: number
  fps: number

  /** Rate the file is built on, when it prints one. Uneven frames sit on its steps. */
  baseFps: number | null
  hasAudio: boolean
  audioCodec: string | null
  hasAlpha: boolean
  color: VideoColor
  isHdr: boolean
}

/**
 * Numbered PNG name the engine smoke and the file frame loop use.
 */
export function frameFileName(index: number): string {
  return `${FRAME_PREFIX}${String(index).padStart(MAX_FRAME_LENGTH, '0')}${FRAME_SUFFIX}`
}

/** A rate from the video line of ffmpeg, such as `24 fps` or `30 tbr`. */
function rateOf(line: string, unit: 'fps' | 'tbr'): number | null {
  const match = new RegExp(`(\\d+(?:\\.\\d+)?)\\s+${unit}`).exec(line)

  if (isNil(match)) {
    return null
  }

  return Number(match[1])
}

function streamFacts(stderr: string): StreamFacts {
  const lines = stderr.split('\n')

  const videoLine = lines.find((line) => {
    return line.includes('Video:')
  })

  const audioLine = lines.find((line) => {
    return line.includes('Audio:')
  })

  const line = videoLine ?? ''
  const audioMatch = /Audio:\s*([^,\s]+)/.exec(audioLine ?? '')

  return {
    videoLine: line,
    fps: rateOf(line, 'fps'),
    baseFps: rateOf(line, 'tbr'),
    hasAudio: !isNil(audioLine),
    audioCodec: audioMatch?.[1] ?? null,
    hasAlpha: /(yuva|argb|rgba|gbrap|pal8)/.test(line),
  }
}

/**
 * Phones store portrait video as landscape plus a quarter turn, and ffmpeg turns it on read.
 */
export function shownSize(size: PixelSize, stderr: string): PixelSize {
  if (/rotation of -?(?:90|270)/.test(stderr)) {
    return { width: size.height, height: size.width }
  }

  return size
}

/**
 * Size a finished video can have. Its colors are stored at half size, so an odd side loses a pixel.
 */
export function evenSize(size: PixelSize): PixelSize {
  return { width: size.width - (size.width % 2), height: size.height - (size.height % 2) }
}

/**
 * Returns video stream facts.
 * Rejects a source without a readable video.
 */
export async function probeVideo(sourcePath: string): Promise<VideoInfo> {
  const [probe, stderr]: [MediaProbe, string] = await Promise.all([
    probeMedia(sourcePath),
    captureStderr(['-i', sourcePath]),
  ])

  const facts = streamFacts(stderr)

  if (isNil(probe.width) || isNil(probe.height) || isNil(facts.fps) || facts.fps <= 0) {
    throw new Error('The video has no readable video stream')
  }

  const size = shownSize({ width: probe.width, height: probe.height }, stderr)

  return {
    durationSec: probe.durationSec ?? 0,
    ...size,
    fps: facts.fps,
    baseFps: facts.baseFps,
    hasAudio: facts.hasAudio,
    audioCodec: facts.audioCodec,
    hasAlpha: facts.hasAlpha,
    color: videoColorOf({
      videoLine: facts.videoLine,
      ...size,
    }),
    isHdr: isHdrLine(facts.videoLine),
  }
}

/**
 * Expected decoded frame count from probe facts.
 */
export function expectedFrameCount(info: VideoInfo): number {
  return Math.max(1, Math.round(info.durationSec * info.fps))
}

/**
 * Rejects a source with more frames than a raw run may decode.
 */
export function assertFrameLimit(expectedFrames: number): void {
  if (expectedFrames > VIDEO_TOOL_MAX_FRAMES) {
    throw new Error(
      `The video has ${String(expectedFrames)} frames, the limit is ${String(VIDEO_TOOL_MAX_FRAMES)}`,
    )
  }
}

/**
 * Container that can carry H.264.
 * Keeps mov or mp4, everything else falls back to mp4.
 */
export function videoContainerFor(sourcePath: string): string {
  const ext = path.extname(sourcePath).replace('.', '').toLowerCase()

  if (ext === 'mp4' || ext === 'mov') {
    return ext
  }

  return 'mp4'
}
