import 'server-only'

import type { MaskFrame } from '@/core/mask/frame'

import sharp, { sharpQueue } from '../../media/sharp'

interface PadPngToFrameParams {
  png: Buffer
  frame: MaskFrame
}

interface MirrorAxis {
  pad: number
  size: number
}

const PAD_BLUR_SIGMA = 8

/**
 * Index in the source that a frame coordinate reflects to. The source edge is
 * the fold line, so padding repeats the nearest content and never black.
 */
function mirrorIndex(position: number, axis: MirrorAxis): number {
  const { pad, size } = axis
  let index = position - pad

  if (position < pad) {
    index = pad - 1 - position
  } else if (position >= pad + size) {
    index = size - 1 - (position - pad - size)
  }

  return Math.max(0, Math.min(size - 1, index))
}

interface FrameRaw {
  data: Buffer
  width: number
  height: number
}

async function frameRaw(params: PadPngToFrameParams): Promise<FrameRaw> {
  const { png, frame } = params
  const { padX, padY, frameWidth, frameHeight } = frame

  const source = await sharpQueue.run(() => {
    return sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  })

  const { width, height } = source.info
  const data = Buffer.alloc(frameWidth * frameHeight * 4)

  for (let y = 0; y < frameHeight; y += 1) {
    const sourceY = mirrorIndex(y, { pad: padY, size: height })

    for (let x = 0; x < frameWidth; x += 1) {
      const sourceX = mirrorIndex(x, { pad: padX, size: width })
      const from = (sourceY * width + sourceX) * 4
      const to = (y * frameWidth + x) * 4

      source.data.copy(data, to, from, from + 4)
    }
  }

  return { data, width: frameWidth, height: frameHeight }
}

async function blurRaw(image: FrameRaw): Promise<Buffer> {
  return sharpQueue.run(() => {
    return sharp(image.data, {
      raw: { width: image.width, height: image.height, channels: 4 },
    })
      .blur(PAD_BLUR_SIGMA)
      .raw()
      .toBuffer()
  })
}

interface CombineRawParams {
  source: FrameRaw
  blurred: Buffer
  frame: MaskFrame
}

/**
 * Keeps the sharp source inside its rect and the blurred reflection outside,
 * so the model sees a continuous scene past the edge without a hard seam.
 */
async function combineRaw(params: CombineRawParams): Promise<Buffer> {
  const { source, blurred, frame } = params
  const { padX, padY, sourceWidth, sourceHeight } = frame
  const out = Buffer.from(blurred)
  const rowBytes = sourceWidth * 4

  for (let y = 0; y < sourceHeight; y += 1) {
    const from = ((y + padY) * source.width + padX) * 4

    source.data.copy(out, from, from, from + rowBytes)
  }

  return out
}

/**
 * Pads a guide image to the request frame with mirrored edge content, softly
 * blurred, instead of opaque black bars.
 */
export async function padPngToFrame(params: PadPngToFrameParams): Promise<Buffer> {
  const { png, frame } = params

  if (frame.padX === 0 && frame.padY === 0) {
    return png
  }

  const source = await frameRaw({ png, frame })
  const blurred = await blurRaw(source)
  const combined = await combineRaw({ source, blurred, frame })

  return sharpQueue.run(() => {
    return sharp(combined, {
      raw: { width: frame.frameWidth, height: frame.frameHeight, channels: 4 },
    })
      .png()
      .toBuffer()
  })
}
