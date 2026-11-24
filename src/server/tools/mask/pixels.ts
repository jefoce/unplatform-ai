import 'server-only'

import { MASK_GUIDE_FEATHER_MIN_PX } from '@/core/constants'
import type { MaskAreaRect } from '@/core/mask/areas'
import { featherMask } from '@/core/tools/mask/mask-ops'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

export interface RgbaPixels {
  data: Buffer
  width: number
  height: number
}

/**
 * RGBA pixels of an image or PNG buffer, rotated upright first.
 */
export async function readRgba(input: string | Buffer): Promise<RgbaPixels> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(input, SHARP_INPUT_OPTIONS)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return { data, width: info.width, height: info.height }
}

export interface MaskPixelsParams {
  png: Buffer
  width: number
  height: number
}

/**
 * Mask coverage at the image size, 0 to 255.
 */
export async function readMaskRaw(params: MaskPixelsParams): Promise<Uint8Array> {
  const { png, width, height } = params

  const { data } = await sharpQueue.run(() => {
    return sharp(png, SHARP_INPUT_OPTIONS)
      .greyscale()
      .resize({ width, height, fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return new Uint8Array(data)
}

export interface MaskAlphaParams extends MaskPixelsParams {
  featherPx: number
}

/**
 * Feather width is capped by MASK_FEATHER_MAX_PX. Coverage never spreads
 * past the hard mask, so pixels outside stay untouched.
 */
export async function readMaskAlpha(params: MaskAlphaParams): Promise<Uint8Array> {
  const { png, width, height, featherPx } = params

  const mask = await readMaskRaw({ png, width, height })

  if (featherPx <= 0) {
    return mask
  }

  const feathered = featherMask({ mask, width, height, px: featherPx })

  for (let index = 0; index < feathered.length; index += 1) {
    feathered[index] = Math.min(feathered[index] ?? 0, mask[index] ?? 0)
  }

  return feathered
}

/**
 * Feather for a guide area: 4 px or 1% of the short side, whichever is larger.
 */
export function areaFeatherPx(width: number, height: number): number {
  return Math.max(MASK_GUIDE_FEATHER_MIN_PX, Math.round(Math.min(width, height) * 0.01))
}

/**
 * Bounding box of the painted pixels, normalized. An empty mask is the
 * whole frame, so its prompt line still carries a position.
 */
export async function maskAreaRect(png: Buffer): Promise<MaskAreaRect> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(png, SHARP_INPUT_OPTIONS).greyscale().raw().toBuffer({ resolveWithObject: true })
  })

  const { width, height } = info
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((data[y * width + x] ?? 0) === 0) {
        continue
      }

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0) {
    return { x: 0, y: 0, w: 1, h: 1 }
  }

  return {
    x: minX / width,
    y: minY / height,
    w: (maxX - minX + 1) / width,
    h: (maxY - minY + 1) / height,
  }
}

/**
 * Source-into-layer blend with an alpha mask.
 */
export interface BlendIntoParams {
  out: Buffer
  layer: Buffer
  alpha: Uint8Array
}

export function blendInto(params: BlendIntoParams): void {
  const { out, layer, alpha } = params

  for (const [index, coverage] of alpha.entries()) {
    if (coverage === 0) {
      continue
    }

    const offset = index * 4
    const weight = coverage / 255

    for (let channel = 0; channel < 4; channel += 1) {
      const under = out[offset + channel] ?? 0
      const over = layer[offset + channel] ?? 0

      out[offset + channel] = Math.round(over * weight + under * (1 - weight))
    }
  }
}
