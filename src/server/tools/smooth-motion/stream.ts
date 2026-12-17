import 'server-only'

import type { SmoothMotionMode } from '@/core/tools/smooth-motion'

import { openRawEncoder, readRawFrames } from '../video/raw-frames'
import type { RifeEngine } from './session'
import type { SmoothProgress } from './smooth-frames'
import { smoothRawFrames } from './smooth-raw'

export interface RunRawSmoothMotionParams {
  sourcePath: string
  outPath: string
  width: number
  height: number
  fps: number
  audioCodec: string | null
  shouldKeepAudio: boolean
  mode: SmoothMotionMode
  engine: RifeEngine
  totalFrames: number
  budgetBytes: number
  spillDir: string
  signal: AbortSignal
  onProgress?: (progress: SmoothProgress) => void
}

/**
 * Decodes, smooths and encodes one video without per-frame image files.
 */
export async function runRawSmoothMotion(params: RunRawSmoothMotionParams): Promise<number> {
  const {
    sourcePath,
    outPath,
    width,
    height,
    fps,
    audioCodec,
    shouldKeepAudio,
    mode,
    engine,
    totalFrames,
    budgetBytes,
    spillDir,
    signal,
    onProgress,
  } = params

  const encoder = openRawEncoder({
    outPath,
    sourcePath,
    width,
    height,
    fps,
    audioCodec,
    shouldKeepAudio,
    signal,
  })

  try {
    const done = await smoothRawFrames({
      frames: readRawFrames({ sourcePath, width, height, signal }),
      encoder,
      width,
      height,
      mode,
      engine,
      totalFrames,
      budgetBytes,
      spillDir,
      signal,
      onProgress,
    })

    await encoder.close()

    return done
  } catch (error) {
    await encoder.abort()

    throw error
  } finally {
    engine.release()
  }
}
