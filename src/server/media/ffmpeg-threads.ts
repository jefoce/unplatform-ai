import 'server-only'

import { isEmpty } from 'lodash-es'

import { ENGINE_THREAD_CAP } from '../tools/onnx/execution-providers.mjs'

export const FFMPEG_THREAD_ARGS = ['-threads', String(ENGINE_THREAD_CAP)] as const

/**
 * Adds the engine thread cap to the input decoder and the output encoder.
 * The last argument is the output path in every runFfmpeg call.
 */
export function ffmpegThreadedArgs(args: string[]): string[] {
  if (isEmpty(args)) {
    return []
  }

  const output = args.at(-1) ?? ''

  return [...FFMPEG_THREAD_ARGS, ...args.slice(0, -1), ...FFMPEG_THREAD_ARGS, output]
}
