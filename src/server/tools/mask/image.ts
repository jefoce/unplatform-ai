import 'server-only'

import { featherMask, growMask, invertMask, shrinkMask } from '@/core/tools/mask/mask-ops'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

export interface RawImage {
  data: Buffer
  width: number
  height: number
}

interface ComposeParams {
  source: RawImage
  mask: Uint8Array
}

interface ApplyMaskOpsParams {
  mask: Uint8Array
  width: number
  height: number
  isInvert: boolean
  grow: number
  feather: number
}

interface ResizeMaskParams {
  mask: Buffer
  width: number
  height: number
}

interface EncodePngParams {
  data: Buffer | Uint8Array
  width: number
  height: number
}

interface EncodeMaskParams {
  mask: Uint8Array
  width: number
  height: number
}

export async function readRgb(file: string): Promise<RawImage> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS)
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return { data, width: info.width, height: info.height }
}

export async function readMaskPng(mask: Buffer): Promise<RawImage> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(mask, SHARP_INPUT_OPTIONS).greyscale().raw().toBuffer({ resolveWithObject: true })
  })

  return { data, width: info.width, height: info.height }
}

export async function resizeMask(params: ResizeMaskParams): Promise<Uint8Array> {
  const { mask, width, height } = params

  const { data } = await sharpQueue.run(() => {
    return sharp(mask, SHARP_INPUT_OPTIONS)
      .greyscale()
      .resize({ width, height, fit: 'fill' })
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  return new Uint8Array(data)
}

export function applyMaskOps(params: ApplyMaskOpsParams): Uint8Array {
  const { mask, width, height, isInvert, grow, feather } = params
  let next = mask

  if (isInvert) {
    next = invertMask(next)
  }

  if (grow > 0) {
    next = growMask({ mask: next, width, height, px: grow })
  }

  if (grow < 0) {
    next = shrinkMask({ mask: next, width, height, px: -grow })
  }

  if (feather > 0) {
    next = featherMask({ mask: next, width, height, px: feather })
  }

  return next
}

export function composeRgba(params: ComposeParams): Buffer {
  const { source, mask } = params
  const output = Buffer.alloc(source.width * source.height * 4)

  for (const [pixel, element] of mask.entries()) {
    const sourceIndex = pixel * 3
    const targetIndex = pixel * 4

    output[targetIndex] = source.data[sourceIndex] ?? 0
    output[targetIndex + 1] = source.data[sourceIndex + 1] ?? 0
    output[targetIndex + 2] = source.data[sourceIndex + 2] ?? 0
    output[targetIndex + 3] = element ?? 0
  }

  return output
}

export function encodePng(params: EncodePngParams): Promise<Buffer> {
  const { data, width, height } = params

  return sharpQueue.run(() => {
    return sharp(data, {
      raw: { width, height, channels: 4 },
    })
      .png({ compressionLevel: 9 })
      .toBuffer()
  })
}

export function encodeMaskPng(params: EncodeMaskParams): Promise<Buffer> {
  const { mask, width, height } = params
  const rgba = Buffer.alloc(mask.length * 4)

  for (const [pixel, element] of mask.entries()) {
    const value = element ?? 0
    const index = pixel * 4

    rgba[index] = value
    rgba[index + 1] = value
    rgba[index + 2] = value
    rgba[index + 3] = 255
  }

  return encodePng({ data: rgba, width, height })
}
