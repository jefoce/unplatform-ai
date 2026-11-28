import 'server-only'

import { isNil } from 'lodash-es'

import { FFMPEG_TIMEOUTS } from '@/core/constants'

import { runFfmpeg } from '../../media/ffmpeg'
import { framePattern, throwIfAborted } from './frames'

export interface EncodeFramesParams {
  framesDir: string
  fps: number
  sourcePath: string
  outPath: string
  audioCodec: string | null
  signal: AbortSignal
  shouldKeepAudio?: boolean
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

