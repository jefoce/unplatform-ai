import 'server-only'

import { isNil } from 'lodash-es'

import { SMOOTH_MOTION_THUMB_PX } from '@/core/constants'
import type { SmoothMotionMode } from '@/core/tools/smooth-motion'

import sharp, { sharpQueue } from '../../media/sharp'
import { createFrameStore, type StoredFrame } from '../video/frame-store'
import type { RawFramesEncoder } from '../video/raw-frames'
import { isSceneCut, outputFrameCount, timestepsFor } from './interpolate'
import type { RifeEngine } from './session'
import { interpolatePair, type SmoothImage, throwIfAborted } from './smooth-frames'

export interface SmoothRawFramesParams {
  frames: AsyncIterable<Buffer>
  encoder: RawFramesEncoder
  width: number
  height: number
  mode: SmoothMotionMode
  engine: RifeEngine
  totalFrames: number
  budgetBytes: number
  spillDir: string
  signal: AbortSignal
  onProgress?: (progress: SmoothProgress) => void
}

interface SmoothProgress {
  done: number
  total: number
}

interface RgbaImageParams {
  target: Uint8ClampedArray
  frame: Buffer
  width: number
  height: number
}

interface ThumbParams {
  frame: Buffer
  width: number
  height: number
}

interface RgbIntoParams {
  target: Buffer
  image: SmoothImage
}

interface SourceImageParams {
  images: [Uint8ClampedArray, Uint8ClampedArray]
  slot: number
}

interface SourceImage {
  data: Uint8ClampedArray
  slot: number
}

/**
 * Alternates the two rgba buffers so the current frame and its pair never
 * share one, and the freed buffer is rewritten before it is handed out again.
 */
function sourceImage(params: SourceImageParams): SourceImage {
  const { images, slot } = params

  if (slot === 0) {
    return { data: images[0], slot: 1 }
  }

  return { data: images[1], slot: 0 }
}

/**
 * Fills a reused rgba buffer so the loop allocates no image per frame.
 */
function fillRgba(params: RgbaImageParams): void {
  const { target, frame, width, height } = params

  for (let index = 0; index < width * height; index += 1) {
    target[index * 4] = frame[index * 3] ?? 0
    target[index * 4 + 1] = frame[index * 3 + 1] ?? 0
    target[index * 4 + 2] = frame[index * 3 + 2] ?? 0
    target[index * 4 + 3] = 255
  }
}

/**
 * Fills a reused rgb buffer. The encoder flushes each write before it returns,
 * so the next frame may overwrite it safely.
 */
function fillRgb(params: RgbIntoParams): void {
  const { target, image } = params
  const { data, width, height } = image

  for (let index = 0; index < width * height; index += 1) {
    target[index * 3] = data[index * 4] ?? 0
    target[index * 3 + 1] = data[index * 4 + 1] ?? 0
    target[index * 3 + 2] = data[index * 4 + 2] ?? 0
  }
}

async function thumbOf(params: ThumbParams): Promise<Uint8Array> {
  const { frame, width, height } = params

  const thumb = await sharpQueue.run(async () => {
    return sharp(frame, { raw: { width, height, channels: 3 } })
      .resize(SMOOTH_MOTION_THUMB_PX, SMOOTH_MOTION_THUMB_PX, { fit: 'fill' })
      .greyscale()
      .raw()
      .toBuffer()
  })

  return new Uint8Array(thumb)
}

/**
 * Smooths raw rgb24 frames into the encoder, holding only the neighbor pair.
 * A frame pair that passes the memory budget spills to the per-run temp dir.
 */
export async function smoothRawFrames(params: SmoothRawFramesParams): Promise<number> {
  const {
    frames,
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
  } = params

  const store = createFrameStore({ dir: spillDir, budgetBytes })
  const total = outputFrameCount({ frameCount: totalFrames, mode })
  const times = timestepsFor({ mode })

  const sourceImages: [Uint8ClampedArray, Uint8ClampedArray] = [
    new Uint8ClampedArray(width * height * 4),
    new Uint8ClampedArray(width * height * 4),
  ]

  const output = Buffer.allocUnsafe(width * height * 3)

  let imageSlot = 0
  let firstRef: StoredFrame | null = null
  let first: SmoothImage | null = null
  let previousThumb: Uint8Array | null = null
  let done = 0

  const emit = async (image: SmoothImage): Promise<void> => {
    fillRgb({ target: output, image })

    await encoder.write(output)

    done += 1
    onProgress?.({ done, total })
  }

  for await (const frame of frames) {
    throwIfAborted(signal, engine)

    const ref = await store.put(frame)
    const data = await store.take(ref)
    const source = sourceImage({ images: sourceImages, slot: imageSlot })

    imageSlot = source.slot
    fillRgba({ target: source.data, frame: data, width, height })

    const image: SmoothImage = { width, height, data: source.data }
    const thumb = await thumbOf({ frame: data, width, height })

    if (isNil(first) || isNil(firstRef) || isNil(previousThumb)) {
      first = image
      firstRef = ref
      previousThumb = thumb

      await emit(image)

      continue
    }

    const isCut = isSceneCut({ first: previousThumb, second: thumb })

    for (const timestep of times) {
      throwIfAborted(signal, engine)

      let mid = first

      if (!isCut) {
        mid = await interpolatePair({ first, second: image, timestep, engine, signal })
      }

      await emit(mid)
    }

    await emit(image)
    await store.drop(firstRef)

    first = image
    firstRef = ref
    previousThumb = thumb
  }

  if (isNil(first) || isNil(firstRef)) {
    throw new Error('No frames to smooth')
  }

  // Repeat the last frame so the output lasts the source duration exactly.
  while (done < total) {
    throwIfAborted(signal, engine)

    await emit(first)
  }

  await store.drop(firstRef)
  throwIfAborted(signal, engine)

  return done
}
