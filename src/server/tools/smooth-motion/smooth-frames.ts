import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty } from 'lodash-es'

import { SMOOTH_MOTION_HD_LONG_SIDE_PX, SMOOTH_MOTION_THUMB_PX } from '@/core/constants'
import type { SmoothMotionMode } from '@/core/tools/smooth-motion'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { frameFileName } from '../video/frames'
import { isSceneCut, outputFrameCount, timestepsFor } from './interpolate'
import type { RifeEngine } from './session'

export interface SmoothImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface SmoothProgress {
  done: number
  total: number
}

interface SmoothFramesParams {
  frames: string[]
  outDir: string
  mode: SmoothMotionMode
  engine: RifeEngine
  signal: AbortSignal
  onProgress?: (progress: SmoothProgress) => void
}

interface PairParams {
  first: SmoothImage
  second: SmoothImage
  timestep: number
  engine: RifeEngine
  signal: AbortSignal
}

export function throwIfAborted(signal: AbortSignal, engine: RifeEngine): void {
  if (signal.aborted) {
    engine.abort()

    throw new Error('Tool cancelled')
  }
}

async function readFrame(file: string): Promise<SmoothImage> {
  const decoded = await sharpQueue.run(async () => {
    return sharp(file, SHARP_INPUT_OPTIONS)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  }
}

async function readThumb(file: string): Promise<Uint8Array> {
  const thumb = await sharpQueue.run(async () => {
    return sharp(file, SHARP_INPUT_OPTIONS)
      .resize(SMOOTH_MOTION_THUMB_PX, SMOOTH_MOTION_THUMB_PX, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer()
  })

  return new Uint8Array(thumb)
}

interface ResizeImageParams {
  image: SmoothImage
  width: number
  height: number
}

async function resizeImage(params: ResizeImageParams): Promise<SmoothImage> {
  const { image, width, height } = params
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  const decoded = await sharpQueue.run(async () => {
    return sharp(pixels, { raw: { width: image.width, height: image.height, channels: 4 } })
      .resize(width, height, { kernel: 'lanczos3' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  }
}

export async function interpolatePair(params: PairParams): Promise<SmoothImage> {
  const { first, second, timestep, engine, signal } = params
  const longSide = Math.max(first.width, first.height)

  if (longSide <= SMOOTH_MOTION_HD_LONG_SIDE_PX) {
    return engine.run({ first, second, timestep }, signal)
  }

  // The shipped export takes dynamic shapes and has no half scale input,
  // so a 1080p plus frame processes at 1920 and the blend comes back up.
  const ratio = SMOOTH_MOTION_HD_LONG_SIDE_PX / longSide
  const width = Math.round(first.width * ratio)
  const height = Math.round(first.height * ratio)
  const smallFirst = await resizeImage({ image: first, width, height })
  const smallSecond = await resizeImage({ image: second, width, height })

  throwIfAborted(signal, engine)

  const blended = await engine.run({ first: smallFirst, second: smallSecond, timestep }, signal)

  return resizeImage({ image: blended, width: first.width, height: first.height })
}

async function writeFrame(params: WriteFrameParams): Promise<void> {
  const { outDir, index, image } = params
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  await sharpQueue.run(async () => {
    return sharp(pixels, { raw: { width: image.width, height: image.height, channels: 4 } })
      .png()
      .toFile(path.join(outDir, frameFileName(index)))
  })
}

interface WriteFrameParams {
  outDir: string
  index: number
  image: SmoothImage
}

/**
 * Writes the smoothed frame sequence.
 * Progress counts output frames, and a scene cut repeats the first frame.
 * An abort between frames kills the worker, where no request is pending.
 */
export async function smoothFrames(params: SmoothFramesParams): Promise<number> {
  const { frames, outDir, mode, engine, signal, onProgress } = params

  if (isEmpty(frames)) {
    throw new Error('No frames to smooth')
  }

  await fs.mkdir(outDir, { recursive: true })

  const total = outputFrameCount({ frameCount: frames.length, mode })
  const times = timestepsFor({ mode })
  const firstFile = frames[0]
  let done = 0
  let first = await readFrame(firstFile ?? '')
  let previousThumb = await readThumb(firstFile ?? '')

  const emit = async (image: SmoothImage): Promise<void> => {
    await writeFrame({ outDir, index: done, image })
    done += 1
    onProgress?.({ done, total })
  }

  throwIfAborted(signal, engine)

  await emit(first)

  for (let index = 1; index < frames.length; index += 1) {
    throwIfAborted(signal, engine)

    const file = frames[index] ?? ''
    const second = await readFrame(file)
    const thumb = await readThumb(file)
    const isCut = isSceneCut({ first: previousThumb, second: thumb })

    for (const timestep of times) {
      throwIfAborted(signal, engine)

      let mid = first

      if (!isCut) {
        mid = await interpolatePair({ first, second, timestep, engine, signal })
      }

      await emit(mid)
    }

    await emit(second)

    first = second
    previousThumb = thumb
  }

  // Repeat the last frame so the output lasts the source duration exactly.
  while (done < total) {
    throwIfAborted(signal, engine)

    await emit(first)
  }

  throwIfAborted(signal, engine)

  return done
}
