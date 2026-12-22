import type { MlxModelKind } from './mlx-layouts'
import type { MlxSize } from './user-preset'

const GB = 1_000_000_000

/** macOS lets the GPU use about this share of all memory. */
const GPU_SHARE = 0.75

/** Beside the weights: 2 GB that MLX keeps for reuse is part of the first, a megapixel is of one pass. */
const IMAGE_FIXED_BYTES = 1.7 * GB
const IMAGE_BYTES_PER_MEGAPIXEL = GB

/** One tile of an enlarged image, and the finished picture around it. */
const ENLARGED_PASS_MEGAPIXELS = 6

/** LTX-2.5 loads its parts one after another, so its weights are never in memory together. */
const VIDEO_WEIGHT_SHARE = 0.42
const VIDEO_BYTES_PER_MEGAPIXEL_FRAME = 0.175 * GB
const VIDEO_FPS = 24

export interface MlxRunShape extends MlxSize {
  kind: MlxModelKind
  weightsBytes: number

  /** Drawn at half size, then in tiles, so its full size never adds to the peak. */
  isEnlarged: boolean

  /** Length of a video, null for an image. */
  seconds: number | null
}

/**
 * Most memory one run takes, as macOS counts it. An estimate.
 * Measured on an M4 Max with FLUX.2 klein 4B and LTX-2.5, both 4-bit.
 */
export function estimateMlxMemoryBytes(shape: MlxRunShape): number {
  const { kind, weightsBytes, width, height, seconds, isEnlarged } = shape
  const megapixels = (width * height) / 1_000_000

  if (kind === 'video') {
    const frames = (seconds ?? 0) * VIDEO_FPS

    return weightsBytes * VIDEO_WEIGHT_SHARE + megapixels * frames * VIDEO_BYTES_PER_MEGAPIXEL_FRAME
  }

  const pass = isEnlarged ? ENLARGED_PASS_MEGAPIXELS : megapixels

  return weightsBytes + IMAGE_FIXED_BYTES + pass * IMAGE_BYTES_PER_MEGAPIXEL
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
