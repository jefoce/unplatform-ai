import 'server-only'

import sharp from 'sharp'

import { sharpQueue } from '../../media/sharp'

export type RgbChannels = [number, number, number]

interface BlurBufferParams {
  data: Buffer
  width: number
  height: number
  channels: 1 | 3
  sigma: number
}

/**
 * Gaussian blur of a raw channel buffer. Below a third of a pixel the copy is exact.
 */
export async function blurBuffer(params: BlurBufferParams): Promise<Buffer> {
  const { data, width, height, channels, sigma } = params

  if (sigma < 0.3) {
    return Buffer.from(data)
  }

  return sharpQueue.run(() => {
    const pipeline = sharp(data, { raw: { width, height, channels } }).blur(sigma)

    if (channels === 1) {
      return pipeline.toColourspace('b-w').raw().toBuffer()
    }

    return pipeline.raw().toBuffer()
  })
}

/**
 * Rounds a 0..255 value into a byte.
 */
export function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

interface MixComponentParams {
  lower: number
  upper: number
  frac: number
}

export function mixComponent(params: MixComponentParams): number {
  const { lower, upper, frac } = params

  return clampByte(lower * (1 - frac) + upper * frac)
}

interface MixCopyParams {
  copies: readonly Buffer[]
  fallback: Buffer
  index: number
  position: number
}

/**
 * Interpolates the copies at one position in the layer stack.
 */
export function mixCopyAt(params: MixCopyParams): RgbChannels {
  const { copies, fallback, index, position } = params
  const last = Math.max(0, copies.length - 1)
  const lower = Math.min(last, Math.floor(position))
  const upper = Math.min(last, lower + 1)
  const frac = position - lower
  const lowerCopy = copies[lower] ?? fallback
  const upperCopy = copies[upper] ?? fallback
  const pixel: RgbChannels = [0, 0, 0]

  for (const channel of [0, 1, 2]) {
    pixel[channel] = mixComponent({
      lower: lowerCopy[index * 3 + channel] ?? 0,
      upper: upperCopy[index * 3 + channel] ?? 0,
      frac,
    })
  }

  return pixel
}
