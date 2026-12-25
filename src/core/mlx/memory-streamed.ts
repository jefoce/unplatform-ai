import type { MlxRunShape } from './run-shape'

const GB = 1_000_000_000
const VIDEO_FPS = 24

interface StreamedImage {
  fixedBytes: number
  bytesPerMegapixel: number
}

/** Most models end up close together, because only two layers are in memory at a time. */
const STREAMED_IMAGE: StreamedImage = { fixedBytes: 1.7 * GB, bytesPerMegapixel: 1.35 * GB }

/** By the start of the original name. Measured with the 4-bit files at 1024 and 2048 pixels. */
const STREAMED_IMAGES: readonly (readonly [string, StreamedImage])[] = [
  ['qwen/qwen-image-2.1', { fixedBytes: 3.2 * GB, bytesPerMegapixel: 1.2 * GB }],
  ['krea/krea-2', { fixedBytes: 4 * GB, bytesPerMegapixel: 0.9 * GB }],
  ['ideogram-ai/ideogram-4', { fixedBytes: 0.7 * GB, bytesPerMegapixel: 3.4 * GB }],
  ['circlestone-labs/anima', { fixedBytes: 4.6 * GB, bytesPerMegapixel: 0.2 * GB }],
]

/** One tile of an enlarged image, and the finished picture around it. */
const ENLARGED_PASS_MEGAPIXELS = 5

/** MiniMax-H3 through MLX-Gen, from the peak its author measured. */
const H3_FIXED_BYTES = 11 * GB
const H3_BYTES_PER_MEGAPIXEL_FRAME = 0.022 * GB

/**
 * LTX-2.5, 4-bit, from 2 seconds at 480p to 5 seconds at 720p. The same clip took 4.8 GB in one run and
 * 6.8 GB in another, so this follows the highest.
 */
const LTX_FIXED_BYTES = 5.4 * GB
const LTX_BYTES_PER_MEGAPIXEL_FRAME = 0.03 * GB

/** Pictures are read before the first step, beside what is there already. Measured at 1024 pixels. */
const IMAGE_REFERENCE_BYTES = 2.5 * GB
const LTX_REFERENCE_BYTES = 4.2 * GB

/**
 * Most memory of a run whose layers come from the disk. The size of the model hardly matters.
 * LTX-2.5 reads its LoRAs layer by layer as well, so they add nothing there.
 */
export function streamedBytes(shape: MlxRunShape): number {
  const megapixels = (shape.width * shape.height) / 1_000_000
  const volume = megapixels * (shape.seconds ?? 0) * VIDEO_FPS

  if (shape.isH3) {
    return H3_FIXED_BYTES + volume * H3_BYTES_PER_MEGAPIXEL_FRAME + shape.adapterBytes
  }

  if (shape.kind === 'video') {
    const pictures = shape.hasReferences ? LTX_REFERENCE_BYTES : 0

    return LTX_FIXED_BYTES + volume * LTX_BYTES_PER_MEGAPIXEL_FRAME + pictures
  }

  const pass = shape.isEnlarged ? ENLARGED_PASS_MEGAPIXELS : megapixels
  const name = shape.base.toLowerCase()

  const found = STREAMED_IMAGES.find(([start]) => {
    return name.startsWith(start)
  })

  const { fixedBytes, bytesPerMegapixel } = found?.[1] ?? STREAMED_IMAGE

  const pictures = shape.hasReferences ? IMAGE_REFERENCE_BYTES : 0

  return fixedBytes + pass * bytesPerMegapixel + pictures + shape.adapterBytes
}
