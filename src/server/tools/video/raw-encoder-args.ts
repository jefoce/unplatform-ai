import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

import { ENGINE_THREAD_CAP } from '../onnx/execution-providers.mjs'
import { encodeColorArgs, type VideoColor } from './color'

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
  signal: AbortSignal
}

/**
 * Builds ffmpeg args for one raw rgb24 encode and caps the x264 threads.
 */
export function rawEncoderArgs(params: RawEncoderParams): string[] {
  const { outPath, sourcePath, width, height, fps, audioCodec, color, scaleTo } = params
  const { shouldKeepAudio = true } = params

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
    '-i',
    sourcePath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0?',
  ]

  args.push(...encodeColorArgs(color, scaleTo))
  args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium')
  args.push('-threads', String(ENGINE_THREAD_CAP))

  if (!shouldKeepAudio) {
    args.push('-an')
  } else if (!isNil(audioCodec)) {
    args.push('-c:a', 'copy')
  }

  args.push('-y', outPath)

  return args
}
