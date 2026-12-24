import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import type { MattingKernel } from '@/core/models/model-constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import sharp, { sharpQueue } from '../../media/sharp'
import type { ContentRect } from './letterbox'
import type { MattingMask, MattingModelInfo } from './types'

interface MaskResizeParams {
  mask: Float32Array
  width: number
  height: number
  targetWidth: number
  targetHeight: number
  kernel: MattingKernel
}

interface MaskAlphaParams {
  original: PixelBuffer
  model: MattingModelInfo
  mask: MattingMask
  content: ContentRect | null
}

function assertMaskSize(mask: MattingMask, model: PixelSize): void {
  const isSizeMatch = mask.width === model.width && mask.height === model.height
  const isDataMatch = mask.data.length === mask.width * mask.height

  if (!isSizeMatch || !isDataMatch) {
    throw new Error('The matting mask does not match the model input')
  }
}

function cropMask(mask: MattingMask, content: ContentRect): Float32Array {
  const data = new Float32Array(content.width * content.height)

  for (let row = 0; row < content.height; row += 1) {
    const from = (row + content.top) * mask.width + content.left
    const to = row * content.width

    data.set(mask.data.subarray(from, from + content.width), to)
  }

  return data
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

export async function maskAlpha(params: MaskAlphaParams): Promise<Float32Array> {
  const { original, model, mask, content } = params

  assertMaskSize(mask, model)

  let cropped = mask.data
  let cropWidth = mask.width
  let cropHeight = mask.height

  if (!isNil(content)) {
    cropped = cropMask(mask, content)
    cropWidth = content.width
    cropHeight = content.height
  }

  return resizeMask({
    mask: cropped,
    width: cropWidth,
    height: cropHeight,
    targetWidth: original.width,
    targetHeight: original.height,
    kernel: model.kernel,
  })
}
