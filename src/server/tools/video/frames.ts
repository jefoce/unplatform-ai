import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS, VIDEO_TOOL_MAX_FRAMES } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'

import { captureStderr, type MediaProbe, probeMedia, runFfmpeg } from '../../media/ffmpeg'

const FRAME_PREFIX = 'frame-'

const FRAME_SUFFIX = '.png'

const MAX_FRAME_LENGTH = 6

interface StreamFacts {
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
}

export interface ExtractFramesParams {
  sourcePath: string
  outDir: string
  signal: AbortSignal
}

export interface EncodeFramesParams {
  framesDir: string
  fps: number
  sourcePath: string
  outPath: string
  audioCodec: string | null
  signal: AbortSignal
  shouldKeepAudio?: boolean
}

export function frameFileName(index: number): string {
  return `${FRAME_PREFIX}${String(index).padStart(MAX_FRAME_LENGTH, '0')}${FRAME_SUFFIX}`
}

function framePattern(framesDir: string): string {
  return path.join(framesDir, `${FRAME_PREFIX}%06d${FRAME_SUFFIX}`)
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw new Error('Tool cancelled')
  }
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
  }
}

/**
 * Decodes every video frame to a numbered PNG.
 */
export async function extractFrames(params: ExtractFramesParams): Promise<string[]> {
  const { sourcePath, outDir, signal } = params

  throwIfAborted(signal)

  await fs.mkdir(outDir, { recursive: true })

  await runFfmpeg({
    args: [
      '-i',
      sourcePath,
      '-map',
      '0:v:0',
      '-an',
      '-fps_mode',
      'passthrough',
      '-start_number',
      '0',
      '-y',
      framePattern(outDir),
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoExtract,
    signal,
  })

  const frames = await listFrames(outDir)

  if (isEmpty(frames)) {
    throw new Error('No frames were extracted')
  }

  if (frames.length > VIDEO_TOOL_MAX_FRAMES) {
    throw new Error(
      `The video has ${String(frames.length)} frames, the limit is ${String(VIDEO_TOOL_MAX_FRAMES)}`,
    )
  }

  return frames
}

async function listFrames(framesDir: string): Promise<string[]> {
  const names = await fs.readdir(framesDir)

  return names
    .filter((name) => {
      return /^frame-\d{6}\.png$/.test(name)
    })
    .sort((left, right) => {
      return left.localeCompare(right)
    })
    .map((name) => {
      return path.join(framesDir, name)
    })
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

/**
 * Rebuilds one video from numbered PNG frames.
 * Audio comes from the source when it has any.
 */
export async function encodeFrames(params: EncodeFramesParams): Promise<void> {
  const { framesDir, fps, sourcePath, outPath, audioCodec, signal } = params
  const shouldKeepAudio = params.shouldKeepAudio ?? true

  throwIfAborted(signal)

  const args = [
    '-framerate',
    String(fps),
    '-start_number',
    '0',
    '-i',
    framePattern(framesDir),
    '-i',
    sourcePath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0?',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '18',
    '-preset',
    'medium',
  ]

  if (!shouldKeepAudio) {
    args.push('-an')
  }

  if (shouldKeepAudio && !isNil(audioCodec)) {
    args.push('-c:a', 'copy')
  }

  args.push('-y', outPath)

  await runFfmpeg({
    args,
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
    signal,
  })
}

/**
 * Removes one tool temp directory and everything in it.
 */
export async function removeTempDir(target: string): Promise<void> {
  const entries = await fs.readdir(target, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    const child = path.join(target, entry.name)

    if (entry.isDirectory()) {
      await removeTempDir(child)

      continue
    }

    await fs.unlink(child).catch(() => {
      return null
    })
  }

  await fs.rmdir(target).catch(() => {
    return null
  })
}
