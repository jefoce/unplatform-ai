import 'server-only'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { readMaskAlpha, readRgba, type RgbaPixels } from './pixels'

interface ImageSize {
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

/**
 * Union alpha of every mask, one byte per pixel.
 */
function unionAlpha(masks: readonly Uint8Array[]): Uint8Array {
  const first = masks[0] ?? new Uint8Array(0)
  const out = new Uint8Array(first.length)

  for (const mask of masks) {
    for (const [index, value] of mask.entries()) {
      out[index] = Math.max(out[index] ?? 0, value)
    }
  }

  return out
}

interface PasteParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
}

function paste(params: PasteParams): Buffer {
  const { source, model, alpha } = params

  const out = Buffer.from(source.data)

  for (const [pixel, value] of alpha.entries()) {
    if (value === 0) {
      continue
    }

    const offset = pixel * 4
    const ratio = value / 255

    for (let channel = 0; channel < 4; channel += 1) {
      const index = offset + channel
      const modelValue = model.data[index] ?? 0
      const sourceValue = source.data[index] ?? 0

      out[index] = Math.round(modelValue * ratio + sourceValue * (1 - ratio))
    }
  }

  return out
}

function encode(out: Buffer, size: ImageSize): Promise<Buffer> {
  return sharpQueue.run(() => {
    return sharp(out, { raw: { width: size.width, height: size.height, channels: 4 } })
      .png()
      .toBuffer()
  })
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
      return readMaskAlpha({ png: mask.png, width, height, featherPx })
    }),
  )

  return encode(paste({ source, model, alpha: unionAlpha(alphas) }), { width, height })
}
