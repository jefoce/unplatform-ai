import 'server-only'

import { featherMask } from '@/core/tools/mask/mask-ops'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

interface RawRgba {
  data: Buffer
  width: number
  height: number
}

interface CompositeMask {
  png: Buffer
}

export interface CompositeMaskResultParams {
  sourceFile: string
  result: Buffer
  masks: readonly CompositeMask[]
  featherPx: number
}

async function readRgba(input: string | Buffer): Promise<RawRgba> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(input, SHARP_INPUT_OPTIONS)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return { data, width: info.width, height: info.height }
}

interface MaskAlphaParams {
  png: Buffer
  width: number
  height: number
  featherPx: number
}

async function maskAlpha(params: MaskAlphaParams): Promise<Uint8Array> {
  const { png, width, height, featherPx } = params

  const { data } = await sharpQueue.run(() => {
    return sharp(png, SHARP_INPUT_OPTIONS)
      .greyscale()
      .resize({ width, height, fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  const mask = new Uint8Array(data)

  if (featherPx > 0) {
    const feathered = featherMask({ mask, width, height, px: featherPx })

    for (let index = 0; index < feathered.length; index += 1) {
      feathered[index] = Math.min(feathered[index] ?? 0, mask[index] ?? 0)
    }

    return feathered
  }

  return mask
}

/**
 * Pastes the model result only where a mask is set, so every outside pixel
 * stays exactly as it was in the source.
 */
export async function compositeMaskResult(params: CompositeMaskResultParams): Promise<Buffer> {
  const { sourceFile, result, masks, featherPx } = params
  const source = await readRgba(sourceFile)
  const { width, height } = source

  const model = await readRgba(
    await sharpQueue.run(() => {
      return sharp(result, SHARP_INPUT_OPTIONS)
        .resize({ width, height, fit: 'fill' })
        .ensureAlpha()
        .png()
        .toBuffer()
    }),
  )

  const alphas = await Promise.all(
    masks.map((mask) => {
      return maskAlpha({ png: mask.png, width, height, featherPx })
    }),
  )

  const out = Buffer.from(source.data)

  for (let pixel = 0; pixel < width * height; pixel += 1) {
    let alpha = 0

    for (const mask of alphas) {
      const value = mask[pixel] ?? 0

      if (value > alpha) {
        alpha = value
      }
    }

    if (alpha === 0) {
      continue
    }

    const offset = pixel * 4
    const ratio = alpha / 255

    for (let channel = 0; channel < 4; channel += 1) {
      const index = offset + channel
      const modelValue = model.data[index] ?? 0
      const sourceValue = source.data[index] ?? 0

      out[index] = Math.round(modelValue * ratio + sourceValue * (1 - ratio))
    }
  }

  return sharpQueue.run(() => {
    return sharp(out, { raw: { width, height, channels: 4 } })
      .png()
      .toBuffer()
  })
}
