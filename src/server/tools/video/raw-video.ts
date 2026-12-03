import 'server-only'

import type { FrameMode } from './pipeline'
import { openRawEncoder, readRawFrames } from './raw-frames'
import { processRawFrames } from './raw-matting'
import { processRawUpscale } from './raw-upscale'

export interface RunRawMattingParams {
  sourcePath: string
  outPath: string
  width: number
  height: number
  fps: number
  audioCodec: string | null
  mode: FrameMode
  totalFrames: number
  signal: AbortSignal
  onProgress: (progress: number) => Promise<void>
}

/**
 * Runs the raw matting loop for one video and returns the provider used.
 */
export async function runRawMattingVideo(params: RunRawMattingParams): Promise<string | null> {
  const {
    sourcePath,
    outPath,
    width,
    height,
    fps,
    audioCodec,
    mode,
    totalFrames,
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
    signal,
  })

  try {
    const provider = await processRawFrames({
      frames: readRawFrames({ sourcePath, width, height, signal }),
      encoder,
      mode,
      width,
      height,
      totalFrames,
      signal,
      onProgress,
    })

    await encoder.close()

    return provider
  } catch (error) {
    encoder.abort()

    throw error
  }
}

export interface RunRawUpscaleParams {
  sourcePath: string
  outPath: string
  width: number
  height: number
  outWidth: number
  outHeight: number
  fps: number
  audioCodec: string | null
  mode: FrameMode
  totalFrames: number
  budgetBytes: number
  spillDir: string
  signal: AbortSignal
  onProgress: (progress: number) => Promise<void>
}

/**
 * Runs the raw upscale loop for one video and returns the provider used.
 */
export async function runRawUpscaleVideo(params: RunRawUpscaleParams): Promise<void> {
  const {
    sourcePath,
    outPath,
    width,
    height,
    outWidth,
    outHeight,
    fps,
    audioCodec,
    mode,
    totalFrames,
    budgetBytes,
    spillDir,
    signal,
    onProgress,
  } = params

  const encoder = openRawEncoder({
    outPath,
    sourcePath,
    width: outWidth,
    height: outHeight,
    fps,
    audioCodec,
    signal,
  })

  try {
    await processRawUpscale({
      frames: readRawFrames({ sourcePath, width, height, signal }),
      encoder,
      mode,
      width,
      height,
      totalFrames,
      budgetBytes,
      spillDir,
      signal,
      onProgress,
    })

    await encoder.close()
  } catch (error) {
    encoder.abort()

    throw error
  }
}
