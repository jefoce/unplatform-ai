import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

import { ENGINE_THREAD_CAP } from '../onnx/execution-providers.mjs'
import { encodeColorArgs, type VideoColor } from './color'
import { evenSize } from './frames'

interface SoundPart {
  fromSec: number
  lengthSec: number
}

export interface RawEncoderParams {
  outPath: string
  sourcePath: string
  width: number
  height: number
  fps: number
  audioCodec: string | null
  color: VideoColor
  shouldKeepAudio?: boolean
  scaleTo?: PixelSize

  /** Part of the sound, for a temporary file that another render reads. Near lossless. */
  soundPart?: SoundPart
  signal: AbortSignal
}

function soundSeekArgs(part: SoundPart | undefined): string[] {
  if (isNil(part)) {
    return []
  }

  const length = ['-t', String(part.lengthSec)]

  // `-ss 0` is not a no-op. It drops the first AAC frame.
  if (part.fromSec <= 0) {
    return length
  }

  return ['-ss', String(part.fromSec), ...length]
}

/** An odd side loses one pixel, because a finished video can not store it. */
function cropFor(params: RawEncoderParams): PixelSize | undefined {
  const { width, height, scaleTo, soundPart } = params
  const isOdd = width % 2 === 1 || height % 2 === 1

  if (!isOdd || !isNil(scaleTo) || !isNil(soundPart)) {
    return undefined
  }

  return evenSize({ width, height })
}

function qualityArgs(isTemporary: boolean): string[] {
  if (isTemporary) {
    // Full color keeps odd sizes and the color of the grain for the render that reads it.
    return ['-pix_fmt', 'yuv444p', '-crf', '10', '-preset', 'veryfast']
  }

  return ['-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium']
}

/**
 * Builds ffmpeg args for one raw rgb24 encode and caps the x264 threads.
 */
export function rawEncoderArgs(params: RawEncoderParams): string[] {
  const { outPath, sourcePath, width, height, fps, audioCodec, color, scaleTo } = params
  const { shouldKeepAudio = true, soundPart } = params

  const args = [
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-s',
    `${String(width)}x${String(height)}`,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    ...soundSeekArgs(soundPart),
    '-i',
    sourcePath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0?',
  ]

  args.push(...encodeColorArgs(color, { scaleTo, cropTo: cropFor(params) }))
  args.push('-c:v', 'libx264', ...qualityArgs(!isNil(soundPart)))
  args.push('-threads', String(ENGINE_THREAD_CAP))

  if (!shouldKeepAudio) {
    args.push('-an')
  } else if (!isNil(soundPart)) {
    args.push('-c:a', 'pcm_s16le')
  } else if (!isNil(audioCodec)) {
    args.push('-c:a', 'copy')
  }

  args.push('-y', outPath)

  return args
}
