import 'server-only'

import type { PixelSize } from '@/core/media/geometry'
import { edgeAlpha } from '@/core/tools/matting/edges'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

export interface MattingMask {
  width: number
  height: number
  data: Float32Array
}

export interface MattingModelInfo extends PixelSize {
  epUsed: string
}

export interface MattingExecutor {
  modelInfo(): Promise<MattingModelInfo>
  runMask(input: PixelBuffer): Promise<MattingMask>
}

export interface RemoveBackgroundImageParams {
  source: string
  edge: ToolEdgeMode
  executor: MattingExecutor
}

export interface RemoveBackgroundImageResult {
  data: Buffer
  mask: Buffer
  width: number
  height: number
}

export interface ApplyStoredMaskParams {
  source: string
  mask: string
  edge: ToolEdgeMode
}

interface ContentRect {
  width: number
  height: number
  left: number
  top: number
}

interface ContentRectParams {
  width: number
  height: number
  model: PixelSize
}

interface ModelInputParams {
  buffer: PixelBuffer
  content: ContentRect
  model: PixelSize
}

interface MaskResizeParams {
  mask: Float32Array
  width: number
  height: number
  targetWidth: number
  targetHeight: number
}

interface ComposeParams {
  rgb: PixelBuffer
  alpha: Uint8ClampedArray
}

async function decodeImage(source: string): Promise<PixelBuffer> {
  return sharpQueue.run(async () => {
    const decoded = await sharp(source, SHARP_INPUT_OPTIONS)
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
  })
}

function contentRect(params: ContentRectParams): ContentRect {
  const { width, height, model } = params
  const scale = Math.min(model.width / width, model.height / height)
  const contentWidth = Math.max(1, Math.round(width * scale))
  const contentHeight = Math.max(1, Math.round(height * scale))

  return {
    width: contentWidth,
    height: contentHeight,
    left: Math.floor((model.width - contentWidth) / 2),
    top: Math.floor((model.height - contentHeight) / 2),
  }
}

async function resizeForModel(params: ModelInputParams): Promise<PixelBuffer> {
  const { buffer, content, model } = params

  return sharpQueue.run(async () => {
    const decoded = await sharp(Buffer.from(buffer.data), {
      raw: { width: buffer.width, height: buffer.height, channels: buffer.channels },
    })
      .resize(content.width, content.height, { fit: 'fill', kernel: 'cubic' })
      .extend({
        top: content.top,
        left: content.left,
        right: model.width - content.width - content.left,
        bottom: model.height - content.height - content.top,
        background: { r: 0, g: 0, b: 0 },
      })
      .raw()
      .toBuffer({ resolveWithObject: true })

    return {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: 3,
      data: new Uint8ClampedArray(decoded.data),
    }
  })
}

function assertMaskSize(mask: MattingMask, model: PixelSize): void {
  const expected = model.width * model.height

  if (mask.width !== model.width || mask.height !== model.height || mask.data.length !== expected) {
    throw new Error(`The matting model returned a ${mask.width}x${mask.height} mask`)
  }
}

function cropMask(mask: MattingMask, content: ContentRect): Float32Array {
  return Float32Array.from({ length: content.width * content.height }, (_, index) => {
    const x = index % content.width
    const y = Math.floor(index / content.width)
    const source = (content.top + y) * mask.width + content.left + x

    return mask.data[source] ?? 0
  })
}

async function resizeMask(params: MaskResizeParams): Promise<Float32Array> {
  const { mask, width, height, targetWidth, targetHeight } = params

  const bytes = Uint8ClampedArray.from(mask, (value) => {
    return Math.round(value * 255)
  })

  const decoded = await sharpQueue.run(async () => {
    return sharp(Buffer.from(bytes), {
      raw: { width, height, channels: 1 },
    })
      .resize(targetWidth, targetHeight, { fit: 'fill', kernel: 'cubic' })
      .toColourspace('b-w')
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return Float32Array.from(decoded.data, (value) => {
    return value / 255
  })
}

function composeRgba(params: ComposeParams): PixelBuffer {
  const { rgb, alpha } = params

  if (rgb.channels !== 3) {
    throw new Error('Matting needs three color channels')
  }

  if (alpha.length !== rgb.width * rgb.height) {
    throw new Error('The matting mask does not match the image size')
  }

  const data = new Uint8ClampedArray(rgb.width * rgb.height * 4)

  for (const [index, element] of alpha.entries()) {
    const source = index * 3
    const target = index * 4

    data[target] = rgb.data[source] ?? 0
    data[target + 1] = rgb.data[source + 1] ?? 0
    data[target + 2] = rgb.data[source + 2] ?? 0
    data[target + 3] = element ?? 0
  }

  return { width: rgb.width, height: rgb.height, channels: 4, data }
}

interface PngBuffer {
  width: number
  height: number
  channels: 1 | 3 | 4
  data: Uint8ClampedArray
}

async function encodePng(buffer: PngBuffer): Promise<Buffer> {
  return sharpQueue.run(async () => {
    return sharp(Buffer.from(buffer.data), {
      raw: { width: buffer.width, height: buffer.height, channels: buffer.channels },
    })
      .png({ compressionLevel: 9 })
      .toBuffer()
  })
}

function maskBuffer(params: MattingMask): PngBuffer {
  const { width, height, data } = params

  const bytes = Uint8ClampedArray.from(data, (value) => {
    return Math.round(value * 255)
  })

  return { width, height, channels: 1, data: bytes }
}

async function readStoredMask(params: ApplyStoredMaskParams): Promise<Float32Array> {
  const { source, mask } = params
  const target = await sharp(source, SHARP_INPUT_OPTIONS).metadata()
  const width = target.width ?? 0
  const height = target.height ?? 0

  const decoded = await sharpQueue.run(async () => {
    return sharp(mask, SHARP_INPUT_OPTIONS)
      .resize(width, height, { fit: 'fill', kernel: 'cubic' })
      .greyscale()
      .raw()
      .toBuffer()
  })

  return Float32Array.from(decoded, (value) => {
    return value / 255
  })
}

/**
 * Decodes, letterboxes to the session input size and rebuilds an RGBA PNG at
 * the original size. Original RGB values are never changed.
 */
export async function removeBackgroundImage(
  params: RemoveBackgroundImageParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge, executor } = params

  const original = await decodeImage(source)
  const model = await executor.modelInfo()
  const content = contentRect({ width: original.width, height: original.height, model })
  const modelInput = await resizeForModel({ buffer: original, content, model })
  const mask = await executor.runMask(modelInput)

  assertMaskSize(mask, model)

  const cropped = cropMask(mask, content)

  const resized = await resizeMask({
    mask: cropped,
    width: content.width,
    height: content.height,
    targetWidth: original.width,
    targetHeight: original.height,
  })

  const alpha = edgeAlpha({ mask: resized, edge })
  const rgba = composeRgba({ rgb: original, alpha })
  const data = await encodePng(rgba)

  const maskData = await encodePng(
    maskBuffer({ width: original.width, height: original.height, data: resized }),
  )

  return { data, mask: maskData, width: original.width, height: original.height }
}

/**
 * Rebuilds one RGBA version from its stored mask without running the model.
 */
export async function applyStoredMask(
  params: ApplyStoredMaskParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge } = params

  const original = await decodeImage(source)
  const stored = await readStoredMask(params)
  const alpha = edgeAlpha({ mask: stored, edge })
  const rgba = composeRgba({ rgb: original, alpha })
  const data = await encodePng(rgba)

  const maskData = await encodePng(
    maskBuffer({ width: original.width, height: original.height, data: stored }),
  )

  return { data, mask: maskData, width: original.width, height: original.height }
}
