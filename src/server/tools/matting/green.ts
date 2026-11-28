import 'server-only'

import { isNil } from 'lodash-es'

import { GREEN_SCREEN_ALPHA_MIN, GREEN_SCREEN_RGB } from '@/core/constants'
import type { PixelSize } from '@/core/media/geometry'
import type { MattingKernel } from '@/core/models/model-types'
import { edgeAlpha } from '@/core/tools/matting/edges'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import sharp, { sharpQueue } from '../../media/sharp'
import type { MattingMask, MattingModelInfo } from './engine'
import type { ContentRect } from './letterbox'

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

export interface GreenFrameParams {
  original: PixelBuffer
  model: MattingModelInfo
  mask: MattingMask
  content: ContentRect | null
  edge: ToolEdgeMode
}

export function assertMaskSize(mask: MattingMask, model: PixelSize): void {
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

/**
 * Puts the matte over the green screen and returns three-channel raw pixels.
 */
export async function greenFrameFromMask(params: GreenFrameParams): Promise<Buffer> {
  const { original, model, mask, content, edge } = params
  const resized = await maskAlpha({ original, model, mask, content })
  const alpha = edgeAlpha({ mask: resized, edge })
  const [red, green, blue] = GREEN_SCREEN_RGB
  const data = Buffer.alloc(original.width * original.height * 3)

  for (const [index, element] of alpha.entries()) {
    const source = index * 3
    const ratio = element >= GREEN_SCREEN_ALPHA_MIN / 255 ? element : 0

    data[source] = Math.round((original.data[source] ?? 0) * ratio + red * (1 - ratio))
    data[source + 1] = Math.round((original.data[source + 1] ?? 0) * ratio + green * (1 - ratio))
    data[source + 2] = Math.round((original.data[source + 2] ?? 0) * ratio + blue * (1 - ratio))
  }

  return data
}
