import 'server-only'

import { RESTORE_COLOR_THUMB_PX } from '@/core/constants'
import { isGrayThumbnail } from '@/core/tools/restore-gate'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

export interface RgbaImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface EncodedImage {
  data: Buffer
  ext: 'png' | 'jpg'
  width: number
  height: number
  hasAlpha: boolean
}

export interface AbPlane {
  width: number
  height: number
  data: Float32Array
}

/**
 * The neutral gray the colorizer predicts colour for, at model scale.
 */
export interface ColorizeGray {
  width: number
  height: number
  data: Float32Array
}

export interface ColorizeExecutor {
  run: (gray: ColorizeGray, signal?: AbortSignal) => Promise<AbPlane>
}

export interface EncodeRgbaParams extends RgbaImage {
  hasAlpha: boolean
}

/**
 * Decode a file or buffer to straight RGBA.
 */
export async function decodeRgba(source: Buffer | string): Promise<RgbaImage> {
  const decoded = await sharpQueue.run(async () => {
    return sharp(source, SHARP_INPUT_OPTIONS)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  }
}

/**
 * Encode straight RGBA as PNG when the alpha channel matters.
 */
export async function encodeRgba(params: EncodeRgbaParams): Promise<EncodedImage> {
  const { width, height, data, hasAlpha } = params
  const raw = { width, height, channels: 4 as const }
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)

  if (hasAlpha) {
    const buffer = await sharpQueue.run(async () => {
      return sharp(pixels, { raw }).png({ compressionLevel: 9 }).toBuffer()
    })

    return { data: buffer, ext: 'png', width, height, hasAlpha }
  }

  const buffer = await sharpQueue.run(async () => {
    return sharp(pixels, { raw }).removeAlpha().jpeg({ quality: 95 }).toBuffer()
  })

  return { data: buffer, ext: 'jpg', width, height, hasAlpha }
}

export interface ResizeRgbaParams {
  image: RgbaImage
  width: number
  height: number
}

/**
 * Resize straight RGBA with lanczos for a model input.
 */
export async function resizeRgba(params: ResizeRgbaParams): Promise<RgbaImage> {
  const { image, width, height } = params
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  const decoded = await sharpQueue.run(async () => {
    return sharp(pixels, { raw: { width: image.width, height: image.height, channels: 4 } })
      .resize(width, height, { kernel: 'lanczos3' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  }
}

export interface ResizeRawParams {
  data: Uint8Array
  width: number
  height: number
  channels: 1 | 2 | 3 | 4
  outWidth: number
  outHeight: number
}

/**
 * Resize a raw channel plane set, values untouched apart from the filter.
 */
export async function resizeRaw(params: ResizeRawParams): Promise<Uint8Array> {
  const { data, width, height, channels, outWidth, outHeight } = params
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)

  const decoded = await sharpQueue.run(async () => {
    return sharp(pixels, { raw: { width, height, channels } })
      .resize(outWidth, outHeight, { fit: 'fill', kernel: 'lanczos3' })
      .raw()
      .toBuffer()
  })

  return new Uint8Array(decoded)
}

/**
 * Copy one image so callers never share a writable buffer.
 */
export function cloneRgba(image: RgbaImage): RgbaImage {
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) }
}

/**
 * True when a small thumbnail shows no channel spread worth colorizing.
 * The panel uses the same check to disable the Colorize row.
 */
export async function isGrayRgba(image: RgbaImage): Promise<boolean> {
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  const thumb = await resizeRaw({
    data: pixels,
    width: image.width,
    height: image.height,
    channels: 4,
    outWidth: RESTORE_COLOR_THUMB_PX,
    outHeight: RESTORE_COLOR_THUMB_PX,
  })

  return isGrayThumbnail({ data: thumb, channels: 4 })
}
