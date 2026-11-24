import 'server-only'

import { featherMask, growMask } from '@/core/tools/mask/mask-ops'

import sharp, { sharpQueue } from '../../media/sharp'
import type { CleanUpCrop, RawImage } from './geometry'

/**
 * Outward feather of the paste alpha. Pixels past it stay untouched.
 */
const CLEAN_UP_PASTE_FEATHER_PX = 3

interface PaintAlphaParams {
  mask: Uint8Array
  width: number
  height: number
}

/**
 * Box grow then feather, so the blend ramps out past the painted pixels.
 */
export function cleanUpPaintAlpha(params: PaintAlphaParams): Uint8Array {
  const { mask, width, height } = params
  const grown = growMask({ mask, width, height, px: CLEAN_UP_PASTE_FEATHER_PX })

  return featherMask({ mask: grown, width, height, px: CLEAN_UP_PASTE_FEATHER_PX })
}

function indexes(length: number): number[] {
  return Array.from({ length }, (_value, index) => {
    return index
  })
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

interface PasteParams {
  source: RawImage
  model: Buffer
  crop: CleanUpCrop
  alpha: Uint8Array
}

function paste(params: PasteParams): Buffer {
  const { source, model, crop, alpha } = params
  const out = Buffer.from(source.data)

  for (const y of indexes(crop.height)) {
    for (const x of indexes(crop.width)) {
      const sx = crop.left + x
      const sy = crop.top + y
      const index = sy * source.width + sx
      const coverage = alpha[index] ?? 0

      if (coverage === 0) {
        continue
      }

      const weight = coverage / 255
      const modelOffset = (y * crop.width + x) * 3
      const outOffset = index * 4

      for (const channel of indexes(3)) {
        const over = model[modelOffset + channel] ?? 0
        const under = out[outOffset + channel] ?? 0

        out[outOffset + channel] = clampByte(over * weight + under * (1 - weight))
      }
    }
  }

  return out
}

interface ComposeParams {
  source: RawImage
  model: Buffer
  crop: CleanUpCrop
  alpha: Uint8Array
}

/**
 * Paints the model result back into a copy of the source pixels.
 * Coverage never spreads past the grown mask, so outside pixels stay identical.
 */
export function composeResult(params: ComposeParams): Buffer {
  const { source, model, crop, alpha } = params

  return paste({ source, model, crop, alpha })
}

export interface EncodeParams {
  pixels: Buffer
  width: number
  height: number
  format: string | undefined
}

export interface EncodedImage {
  data: Buffer
  ext: string
}

export function encodeResult(params: EncodeParams): Promise<EncodedImage> {
  const { pixels, width, height, format } = params
  const channels = 4

  return sharpQueue.run(async () => {
    const base = sharp(pixels, { raw: { width, height, channels } })

    if (format === 'jpeg') {
      return { data: await base.removeAlpha().jpeg({ quality: 95 }).toBuffer(), ext: 'jpg' }
    }

    if (format === 'webp') {
      return { data: await base.webp({ quality: 95 }).toBuffer(), ext: 'webp' }
    }

    return { data: await base.png().toBuffer(), ext: 'png' }
  })
}
