import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import type { MattingFit, MattingKernel } from '@/core/models/model-types'
import { edgeAlpha } from '@/core/tools/matting/edges'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { type ContentRect, contentRect } from './letterbox'
import type { RunMaskParams } from './run-params'

export interface MattingMask {
  width: number
  height: number
  data: Float32Array
}

export interface MattingModelInfo extends PixelSize {
  epUsed: string
  fit: MattingFit
  kernel: MattingKernel
}

export interface MattingExecutor {
  modelInfo(): Promise<MattingModelInfo>
  runMask(input: PixelBuffer, params?: RunMaskParams): Promise<MattingMask>
}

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
}

export interface ApplyStoredMaskParams {
  source: string
  mask: string
  edge: ToolEdgeMode
}

interface ModelInputParams {
  buffer: PixelBuffer
  model: MattingModelInfo
}

interface ModelInput {
  buffer: PixelBuffer
  content: ContentRect | null
}

interface MaskResizeParams {
  mask: Float32Array
  width: number
  height: number
  targetWidth: number
  targetHeight: number
  kernel: MattingKernel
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

/**
 * Builds the session input the model card expects.
 * Stretch fills the square. Letterbox pads with black bars.
 */
async function prepareForModel(params: ModelInputParams): Promise<ModelInput> {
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

  const decoded = await sharpQueue.run(async () => {
    let pipeline = sharp(Buffer.from(buffer.data), {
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
      data: new Uint8ClampedArray(decoded.data),
    },
    content,
  }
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
  const { mask, width, height, targetWidth, targetHeight, kernel } = params

  const bytes = Uint8ClampedArray.from(mask, (value) => {
    return Math.round(value * 255)
  })

  const decoded = await sharpQueue.run(async () => {
    return sharp(Buffer.from(bytes), {
      raw: { width, height, channels: 1 },
    })
      .resize(targetWidth, targetHeight, { fit: 'fill', kernel })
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
 * Decodes, sizes the frame the way the model card says and rebuilds an RGBA
 * PNG at the original size. Original RGB values are never changed.
 */
export async function removeBackgroundImage(
  params: RemoveBackgroundImageParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge, executor, signal } = params

  const original = await decodeImage(source)
  const model = await executor.modelInfo()
  const modelInput = await prepareForModel({ buffer: original, model })
  const mask = await executor.runMask(modelInput.buffer, { inputKey: source, signal })

  assertMaskSize(mask, model)

  let cropped = mask.data
  let cropWidth = mask.width
  let cropHeight = mask.height

  if (!isNil(modelInput.content)) {
    cropped = cropMask(mask, modelInput.content)
    cropWidth = modelInput.content.width
    cropHeight = modelInput.content.height
  }

  const resized = await resizeMask({
    mask: cropped,
    width: cropWidth,
    height: cropHeight,
    targetWidth: original.width,
    targetHeight: original.height,
    kernel: model.kernel,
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
