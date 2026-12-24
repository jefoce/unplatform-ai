import { isNil } from 'lodash-es'

import type { MlxModelKind } from './mlx-layouts'
import type { MlxDecoder } from './run-settings'
import type { MlxSize } from './user-preset'

const GB = 1_000_000_000

/** macOS lets the GPU use about this share of all memory. */
const GPU_SHARE = 0.75

/** Beside the weights: 2 GB that MLX keeps for reuse is part of the first, a megapixel is of one pass. */
const IMAGE_FIXED_BYTES = 1.7 * GB
const IMAGE_BYTES_PER_MEGAPIXEL = GB

interface ImageMemory {
  bytesPerMegapixel: number

  /** Beside the weights, whatever the size. */
  fixedBytes: number

  /** Reading the prompt takes at least this much beside the weights. */
  leastBytes: number
}

/** FLUX.2 klein, and close to it FLUX 3 klein and Z-Image. */
const LIGHT_IMAGE: ImageMemory = {
  fixedBytes: IMAGE_FIXED_BYTES,
  bytesPerMegapixel: IMAGE_BYTES_PER_MEGAPIXEL,
  leastBytes: 0,
}

/**
 * Models with a large text encoder, or a decoder that holds the whole picture. By the start of the
 * original name. Measured with the 4-bit files from 512 to 2048 pixels, plus 2 GB that MLX keeps.
 */
const HEAVY_IMAGES: readonly (readonly [string, ImageMemory])[] = [
  ['baidu/ernie-image', { fixedBytes: 2.7 * GB, bytesPerMegapixel: GB, leastBytes: 0 }],
  ['krea/krea-2', { fixedBytes: 10 * GB, bytesPerMegapixel: 0.3 * GB, leastBytes: 0 }],
  [
    'black-forest-labs/flux.1-',
    { fixedBytes: 3 * GB, bytesPerMegapixel: 10.8 * GB, leastBytes: 0 },
  ],
  [
    'openmoss-team/moss-image',
    { fixedBytes: 3.5 * GB, bytesPerMegapixel: 7.2 * GB, leastBytes: 0 },
  ],
  ['qwen/qwen-image-2.1', { fixedBytes: 6.3 * GB, bytesPerMegapixel: 1.5 * GB, leastBytes: 0 }],
  [
    'ideogram-ai/ideogram-4',
    { fixedBytes: 2 * GB, bytesPerMegapixel: 11.4 * GB, leastBytes: 12.2 * GB },
  ],
]

function imageMemoryOf(base: string): ImageMemory {
  const name = base.toLowerCase()

  const found = HEAVY_IMAGES.find(([start]) => {
    return name.startsWith(start)
  })

  return found?.[1] ?? LIGHT_IMAGE
}

/** One tile of an enlarged image, and the finished picture around it. */
const ENLARGED_PASS_MEGAPIXELS = 6

/**
 * LTX-2.5 loads its parts one after another, so its weights are never in memory together.
 * Measured from 5 s at 480p (18.5 GB) to 5 s at 1080p (29.9 GB), with the fast decoder in tiles.
 */
const VIDEO_WEIGHT_SHARE = 0.5
const VIDEO_BYTES_PER_MEGAPIXEL_FRAME = 0.059 * GB
const VIDEO_FPS = 24

/** The better decoder holds the whole clip at once. Measured: 51 GB for 5 seconds at 720p. */
const BEST_DECODER_BYTES_PER_MEGAPIXEL_FRAME = 0.5 * GB

/** 5 seconds at 480p. Up to here the better decoder needs only a little more than the rest of the run. */
const BEST_DECODER_FREE_MEGAPIXEL_FRAMES = 46

export function isH3Base(base: string): boolean {
  return base.toLowerCase() === 'minimaxai/minimax-h3'
}

export interface MlxRunShape extends MlxSize {
  kind: MlxModelKind

  /** Original model. */
  base: string
  weightsBytes: number

  /** Drawn at half size, then in tiles, so its full size never adds to the peak. */
  isEnlarged: boolean

  /** Length of a video, null for an image. */
  seconds: number | null

  /** Chosen for a video. Null lets the app choose. */
  decoder: MlxDecoder | null

  /** The MiniMax-H3 engine, which reads most of the model from disk while it runs. */
  isH3: boolean

  /** Reads every block from disk at each step. Only for that engine. */
  isStreamed: boolean
}

/**
 * Most memory one run takes, as macOS counts it. An estimate.
 * Measured on an M4 Max with nine image models and LTX-2.5, all 4-bit.
 */
export function estimateMlxMemoryBytes(shape: MlxRunShape): number {
  const { kind, weightsBytes, width, height, seconds, isEnlarged, isH3 } = shape
  const megapixels = (width * height) / 1_000_000

  if (isH3) {
    return h3Bytes(shape)
  }

  if (kind === 'video') {
    const volume = megapixels * (seconds ?? 0) * VIDEO_FPS
    const drawing = weightsBytes * VIDEO_WEIGHT_SHARE + volume * VIDEO_BYTES_PER_MEGAPIXEL_FRAME

    if (decoderOf(shape) === 'fast') {
      return drawing
    }

    // The two never run at the same time, so the larger one counts.
    return Math.max(drawing, volume * BEST_DECODER_BYTES_PER_MEGAPIXEL_FRAME)
  }

  const pass = isEnlarged ? ENLARGED_PASS_MEGAPIXELS : megapixels

  const { fixedBytes, bytesPerMegapixel, leastBytes } = imageMemoryOf(shape.base)

  return weightsBytes + Math.max(fixedBytes + pass * bytesPerMegapixel, leastBytes)
}

/**
 * MiniMax-H3 through MLX-Gen, from the peaks its author measured at 5 seconds: 35, 40 and 58 GB for
 * the 4, 8 and 16-bit files, or 12 GB with streamed blocks. Not measured by us.
 */
const H3_FIXED_BYTES = 18.6 * GB
const H3_WEIGHT_SHARE = 0.31
const H3_STREAMED_BYTES = 11 * GB
const H3_BYTES_PER_MEGAPIXEL_FRAME = 0.022 * GB

function h3Bytes(shape: MlxRunShape): number {
  const { weightsBytes, width, height, seconds, isStreamed } = shape
  const volume = ((width * height) / 1_000_000) * (seconds ?? 0) * VIDEO_FPS
  const work = volume * H3_BYTES_PER_MEGAPIXEL_FRAME

  if (isStreamed) {
    return H3_STREAMED_BYTES + work
  }

  return H3_FIXED_BYTES + weightsBytes * H3_WEIGHT_SHARE + work
}

/** The decoder of a clip: the user's choice, or the better one while it costs no extra memory. */
export function decoderOf(shape: MlxRunShape): MlxDecoder {
  const { width, height, seconds, decoder } = shape
  const volume = ((width * height) / 1_000_000) * (seconds ?? 0) * VIDEO_FPS

  if (!isNil(decoder)) {
    return decoder
  }

  if (volume <= BEST_DECODER_FREE_MEGAPIXEL_FRAMES) {
    return 'best'
  }

  return 'fast'
}

/** Above this a run has to swap, even with every other app closed. */
export function mlxMemoryLimitBytes(totalBytes: number): number {
  return totalBytes * GPU_SHARE
}

export interface MlxMemoryView {
  neededBytes: number
  freeBytes: number
}

export function gbText(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / GB))} GB`
}
