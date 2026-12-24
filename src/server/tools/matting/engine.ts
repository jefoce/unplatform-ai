import 'server-only'

import { isNil } from 'lodash-es'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import { edgeAlpha } from '@/core/tools/matting/edges'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { maskAlpha } from './green'
import { type ContentRect, contentRect } from './letterbox'
import type { MattingExecutor, MattingMask, MattingModelInfo } from './types'

export interface RemoveBackgroundImageParams {
  source: string
  edge: ToolEdgeMode
  executor: MattingExecutor
  signal?: AbortSignal
}

export interface RemoveBackgroundImageResult {
  data: Buffer
  mask: Buffer
  width: number
  height: number
  epUsed?: string
}

interface ModelInputParams {
  buffer: PixelBuffer
  model: MattingModelInfo
}

export interface MattingInput {
  buffer: PixelBuffer
  content: ContentRect | null
}

interface ComposeParams {
  rgb: PixelBuffer
  alpha: Uint8ClampedArray
}

export async function decodeImage(source: string): Promise<PixelBuffer> {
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

/**
 * Builds the session input the model card expects.
 * Stretch fills the square. Letterbox pads with black bars.
 */
export async function prepareMattingInput(params: ModelInputParams): Promise<MattingInput> {
  const { buffer, model } = params
  let content: ContentRect | null = null

  if (model.fit === 'letterbox') {
    content = contentRect({ width: buffer.width, height: buffer.height, model })
  }

  let targetWidth = model.width
  let targetHeight = model.height

  if (!isNil(content)) {
    targetWidth = content.width
    targetHeight = content.height
  }

  // A view keeps the source window in place, so the caller must not reuse it
  // until this await settles.
  const pixels = Buffer.from(buffer.data.buffer, buffer.data.byteOffset, buffer.data.byteLength)

  const decoded = await sharpQueue.run(async () => {
    let pipeline = sharp(pixels, {
      raw: { width: buffer.width, height: buffer.height, channels: buffer.channels },
    }).resize(targetWidth, targetHeight, { fit: 'fill', kernel: model.kernel })

    if (!isNil(content)) {
      pipeline = pipeline.extend({
        top: content.top,
        left: content.left,
        right: model.width - content.width - content.left,
        bottom: model.height - content.height - content.top,
        background: { r: 0, g: 0, b: 0 },
      })
    }

    return pipeline.raw().toBuffer({ resolveWithObject: true })
  })

  return {
    buffer: {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: 3,
      data: new Uint8ClampedArray(
        decoded.data.buffer,
        decoded.data.byteOffset,
        decoded.data.byteLength,
      ),
    },
    content,
  }
}

export function composeRgba(params: ComposeParams): PixelBuffer {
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

export async function encodePng(buffer: PngBuffer): Promise<Buffer> {
  return sharpQueue.run(async () => {
    return sharp(Buffer.from(buffer.data), {
      raw: { width: buffer.width, height: buffer.height, channels: buffer.channels },
    })
      .png({ compressionLevel: 9 })
      .toBuffer()
  })
}

export function maskBuffer(params: MattingMask): PngBuffer {
  const { width, height, data } = params

  const bytes = Uint8ClampedArray.from(data, (value) => {
    return Math.round(value * 255)
  })

  return { width, height, channels: 1, data: bytes }
}

/**
 * Decodes, sizes the frame the way the model card says and rebuilds an RGBA
 * PNG at the original size. Original RGB values are never changed.
 */
export async function removeBackgroundImage(
  params: RemoveBackgroundImageParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge, executor, signal } = params

  const original = await decodeImage(source)
  const model = await executor.modelInfo()
  const modelInput = await prepareMattingInput({ buffer: original, model })
  const mask = await executor.runMask(modelInput.buffer, { inputKey: source, signal })

  const resized = await maskAlpha({ original, model, mask, content: modelInput.content })
  const alpha = edgeAlpha({ mask: resized, edge })
  const rgba = composeRgba({ rgb: original, alpha })
  const data = await encodePng(rgba)

  const maskData = await encodePng(
    maskBuffer({ width: original.width, height: original.height, data: resized }),
  )

  return {
    data,
    mask: maskData,
    width: original.width,
    height: original.height,
    epUsed: model.epUsed,
  }
}

/**
 * Runs the whole image job in the engine child. The main process decodes
 * nothing and only writes the returned bytes.
 */
export async function removeBackgroundImageJob(
  params: RemoveBackgroundImageParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge, executor, signal } = params

  if (isNil(executor.runImageJob)) {
    throw new Error('The matting executor cannot run image jobs')
  }

  const model = await executor.modelInfo()

  const reply = await executor.runImageJob({
    source,
    edge,
    model,
    maxImagePixels: MAX_IMAGE_PIXELS,
    signal,
  })

  return {
    data: Buffer.from(reply.data),
    mask: Buffer.from(reply.mask),
    width: reply.width,
    height: reply.height,
    epUsed: reply.epUsed,
  }
}
