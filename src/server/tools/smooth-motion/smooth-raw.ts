import 'server-only'

import { isNil } from 'lodash-es'

import { SMOOTH_MOTION_THUMB_PX } from '@/core/constants'
import type { SmoothMotionMode } from '@/core/tools/smooth-motion'

import sharp, { sharpQueue } from '../../media/sharp'
import { createFrameStore, type FrameStore, type StoredFrame } from '../video/frame-store'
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

interface EmitInterpolatedParams {
  times: number[]
  isCut: boolean
  first: SmoothImage
  second: SmoothImage
  engine: RifeEngine
  signal: AbortSignal
  emit: (image: SmoothImage) => Promise<void>
}

interface EmitRepeatedParams {
  first: SmoothImage
  total: number
  current: () => number
  engine: RifeEngine
  signal: AbortSignal
  emit: (image: SmoothImage) => Promise<void>
}

interface SmoothFrameState {
  imageSlot: number
  first: SmoothImage | null
  firstRef: StoredFrame | null
  previousThumb: Uint8Array | null
}

interface SmoothFrameParams {
  frame: Buffer
  store: FrameStore
  sourceImages: [Uint8ClampedArray, Uint8ClampedArray]
  state: SmoothFrameState
  width: number
  height: number
  times: number[]
  engine: RifeEngine
  signal: AbortSignal
  emit: (image: SmoothImage) => Promise<void>
}

const EMPTY_IMAGE = new Uint8ClampedArray(0)
const EMPTY_BUFFER = Buffer.alloc(0)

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

  let output = Buffer.allocUnsafe(width * height * 3)

  const state: SmoothFrameState = {
    imageSlot: 0,
    first: null,
    firstRef: null,
    previousThumb: null,
  }

  let done = 0

  const emit = async (image: SmoothImage): Promise<void> => {
    fillRgb({ target: output, image })

    await encoder.write(output)

    done += 1
    onProgress?.({ done, total })
  }

  try {
    for await (const frame of frames) {
      throwIfAborted(signal, engine)

      await smoothFrame({
        frame,
        store,
        sourceImages,
        state,
        width,
        height,
        times,
        engine,
        signal,
        emit,
      })
    }

    if (isNil(state.first) || isNil(state.firstRef)) {
      throw new Error('No frames to smooth')
    }

    await emitRepeated({
      first: state.first,
      total,
      current: () => {
        return done
      },
      signal,
      engine,
      emit,
    })

    throwIfAborted(signal, engine)

    return done
  } finally {
    if (!isNil(state.firstRef)) {
      await store.drop(state.firstRef)
    }

    await store.clear()
    sourceImages[0] = EMPTY_IMAGE
    sourceImages[1] = EMPTY_IMAGE
    output = EMPTY_BUFFER
  }
}

async function smoothFrame(params: SmoothFrameParams): Promise<void> {
  const { frame, store, sourceImages, state, width, height, times, engine, signal, emit } = params
  const ref = await store.put(frame)
  const data = await store.take(ref)
  const source = sourceImage({ images: sourceImages, slot: state.imageSlot })

  state.imageSlot = source.slot
  fillRgba({ target: source.data, frame: data, width, height })

  const image: SmoothImage = { width, height, data: source.data }
  const thumb = await thumbOf({ frame: data, width, height })

  if (isNil(state.first) || isNil(state.firstRef) || isNil(state.previousThumb)) {
    state.first = image
    state.firstRef = ref
    state.previousThumb = thumb

    await emit(image)

    return
  }

  const isCut = isSceneCut({ first: state.previousThumb, second: thumb })

  await emitInterpolated({
    times,
    isCut,
    first: state.first,
    second: image,
    engine,
    signal,
    emit,
  })

  await emit(image)
  await store.drop(state.firstRef)

  state.first = image
  state.firstRef = ref
  state.previousThumb = thumb
}

async function emitRepeated(params: EmitRepeatedParams): Promise<void> {
  const { first, total, current, engine, signal, emit } = params

  while (current() < total) {
    throwIfAborted(signal, engine)

    await emit(first)
  }
}

async function emitInterpolated(params: EmitInterpolatedParams): Promise<void> {
  const { times, isCut, first, second, engine, signal, emit } = params

  for (const timestep of times) {
    throwIfAborted(signal, engine)

    let mid = first

    if (!isCut) {
      mid = await interpolatePair({ first, second, timestep, engine, signal })
    }

    await emit(mid)
  }
}
