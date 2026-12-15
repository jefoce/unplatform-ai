// @ts-check
import sharp from './sharp-engine.mjs'

/**
 * @typedef {object} DecodedImage
 * @property {number} width
 * @property {number} height
 * @property {3 | 4} channels
 * @property {Uint8ClampedArray} data
 * @property {boolean} hasAlpha
 */

/**
 * @typedef {object} RawImage
 * @property {number} width
 * @property {number} height
 * @property {3 | 4} [channels]
 * @property {boolean} [hasAlpha]
 * @property {Uint8ClampedArray} data
 */

/**
 * @param {string | ArrayBuffer | Uint8Array} source
 * @returns {string | Buffer}
 */
function toInput(source) {
  if (typeof source === 'string') {
    return source
  }

  if (source instanceof Uint8Array) {
    return Buffer.from(source.buffer, source.byteOffset, source.byteLength)
  }

  return Buffer.from(source)
}

/**
 * @param {number} maxImagePixels
 * @returns {{ limitInputPixels: number }}
 */
function inputOptions(maxImagePixels) {
  return { limitInputPixels: maxImagePixels }
}

/**
 * @param {string | ArrayBuffer | Uint8Array} source
 * @param {number} maxImagePixels
 * @returns {Promise<{ format: string | undefined, hasAlpha: boolean }>}
 */
export async function readMetadata(source, maxImagePixels) {
  const metadata = await sharp(toInput(source), inputOptions(maxImagePixels)).metadata()

  return { format: metadata.format, hasAlpha: metadata.hasAlpha ?? false }
}

/**
 * Upscale decode: keep the source alpha channel when the format has one.
 * @param {string | ArrayBuffer | Uint8Array} source
 * @param {number} maxImagePixels
 * @returns {Promise<DecodedImage>}
 */
export async function decodeUpscale(source, maxImagePixels) {
  const metadata = await sharp(toInput(source), inputOptions(maxImagePixels)).metadata()
  const hasAlpha = metadata.hasAlpha ?? false
  let pipeline = sharp(toInput(source), inputOptions(maxImagePixels)).rotate()

  pipeline = hasAlpha ? pipeline.ensureAlpha() : pipeline.removeAlpha()

  const decoded = await pipeline.raw().toBuffer({ resolveWithObject: true })
  const channels = decoded.info.channels

  if (channels !== 3 && channels !== 4) {
    throw new Error(`Unsupported channel count ${String(channels)}`)
  }

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    channels,
    data: new Uint8ClampedArray(decoded.data),
    hasAlpha,
  }
}

/**
 * Matting decode: three color channels in sRGB.
 * @param {string | ArrayBuffer | Uint8Array} source
 * @param {number} maxImagePixels
 * @returns {Promise<RawImage>}
 */
export async function decodeRgb(source, maxImagePixels) {
  const decoded = await sharp(toInput(source), inputOptions(maxImagePixels))
    .rotate()
    .toColourspace('srgb')
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    channels: 3,
    data: new Uint8ClampedArray(decoded.data),
  }
}

/**
 * Clean up and blur decode: four straight channels.
 * @param {string | ArrayBuffer | Uint8Array} source
 * @param {number} maxImagePixels
 * @param {boolean} [rotate]
 * @returns {Promise<RawImage>}
 */
export async function decodeRgba(source, maxImagePixels, rotate = true) {
  const base = sharp(toInput(source), inputOptions(maxImagePixels))
  const pipeline = rotate ? base.rotate() : base
  const decoded = await pipeline.ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    channels: 4,
    data: new Uint8ClampedArray(decoded.data),
  }
}

/**
 * @param {Uint8Array | Uint8ClampedArray} view
 * @returns {ArrayBuffer}
 */
export function toArrayBuffer(view) {
  return /** @type {ArrayBuffer} */ (view.buffer)
}

/**
 * @param {Uint8ClampedArray} data
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @param {'png' | 'jpeg' | 'webp'} format
 * @returns {Promise<{ data: Buffer, ext: string }>}
 */
export async function encodeRaw(data, width, height, channels, format) {
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  const image = sharp(pixels, {
    raw: { width, height, channels: /** @type {1 | 2 | 3 | 4} */ (channels) },
  })

  if (format === 'jpeg') {
    return {
      data: await image.removeAlpha().jpeg({ quality: 95, mozjpeg: true }).toBuffer(),
      ext: 'jpg',
    }
  }

  if (format === 'webp') {
    return { data: await image.webp({ quality: 95 }).toBuffer(), ext: 'webp' }
  }

  return { data: await image.png({ compressionLevel: 9 }).toBuffer(), ext: 'png' }
}

/**
 * @param {Uint8ClampedArray} data
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @returns {Promise<Buffer>}
 */
export async function encodePng(data, width, height, channels) {
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)

  return sharp(pixels, {
    raw: { width, height, channels: /** @type {1 | 2 | 3 | 4} */ (channels) },
  })
    .png({ compressionLevel: 9 })
    .toBuffer()
}

/**
 * @param {Uint8Array | Uint8ClampedArray} data
 * @param {number} width
 * @param {number} height
 * @param {number} channels
 * @param {number} outWidth
 * @param {number} outHeight
 * @param {'lanczos3' | 'cubic' | 'nearest' | 'linear'} [kernel]
 * @param {boolean} [isFill]
 * @returns {Promise<{ width: number, height: number, data: Uint8ClampedArray }>}
 */
export async function resizeRaw(
  data,
  width,
  height,
  channels,
  outWidth,
  outHeight,
  kernel = 'lanczos3',
  isFill = true,
) {
  const pixels = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  const decoded = await sharp(pixels, {
    raw: { width, height, channels: /** @type {1 | 2 | 3 | 4} */ (channels) },
  })
    .resize(outWidth, outHeight, isFill ? { fit: 'fill', kernel } : { kernel })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  }
}
