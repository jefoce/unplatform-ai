import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { VIDEO_TOOL_MAX_FRAMES } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'

import { captureStderr, type MediaProbe, probeMedia } from '../../media/ffmpeg'
import { isHdrLine, type VideoColor, videoColorOf } from './color'

const FRAME_PREFIX = 'frame-'

const FRAME_SUFFIX = '.png'

const MAX_FRAME_LENGTH = 6

interface StreamFacts {
  videoLine: string
  fps: number | null
  hasAudio: boolean
  audioCodec: string | null
  hasAlpha: boolean
}

export interface VideoInfo {
  durationSec: number
  width: number
  height: number
  fps: number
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

function streamFacts(stderr: string): StreamFacts {
  const lines = stderr.split('\n')

  const videoLine = lines.find((line) => {
    return line.includes('Video:')
  })

  const audioLine = lines.find((line) => {
    return line.includes('Audio:')
  })

  let fpsMatch: RegExpExecArray | null = null
  let audioMatch: RegExpExecArray | null = null

  if (!isNil(videoLine)) {
    fpsMatch = /(\d+(?:\.\d+)?)\s+fps/.exec(videoLine)
  }

  if (!isNil(audioLine)) {
    audioMatch = /Audio:\s*([^,\s]+)/.exec(audioLine)
  }

  let fps: number | null = null
  let hasAlpha = false

  if (isNonEmptyString(fpsMatch?.[1])) {
    fps = Number(fpsMatch[1])
  }

  if (isNonEmptyString(videoLine)) {
    hasAlpha = /(yuva|argb|rgba|gbrap|pal8)/.test(videoLine)
  }

  return {
    videoLine: videoLine ?? '',
    fps,
    hasAudio: !isNil(audioLine),
    audioCodec: audioMatch?.[1] ?? null,
    hasAlpha,
  }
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

  return {
    durationSec: probe.durationSec ?? 0,
    width: probe.width,
    height: probe.height,
    fps: facts.fps,
    hasAudio: facts.hasAudio,
    audioCodec: facts.audioCodec,
    hasAlpha: facts.hasAlpha,
    color: videoColorOf({
      videoLine: facts.videoLine,
      width: probe.width,
      height: probe.height,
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
