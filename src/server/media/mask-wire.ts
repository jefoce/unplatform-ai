import 'server-only'

import type { MaskWire } from '@/core/protocol/upai'

import { readMaskPng } from './mask-png'

export const IMAGE_INDEX = 1
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

interface MaskSizeParams {
  mask: Buffer
  width: number
  height: number
}

interface MaskWireRefParams {
  index: number
  sha256: string
}

export function maskWireRef(params: MaskWireRefParams): MaskWire {
  const { index, sha256 } = params

  return { index, image_index: IMAGE_INDEX, url: `upai-upload:${sha256}` }
}

export async function assertMaskSize(params: MaskSizeParams): Promise<void> {
  const { mask, width, height } = params
  const decoded = await readMaskPng(mask)

  if (decoded.width !== width || decoded.height !== height) {
    throw new Error(
      `Mask size ${decoded.width}x${decoded.height} does not match the image size ${width}x${height}`,
    )
  }
}

export function decodeMaskDataUrl(dataUrl: string): Buffer {
  if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
    throw new Error('Mask is not a PNG data URL')
  }

  return Buffer.from(dataUrl.slice(PNG_DATA_URL_PREFIX.length), 'base64')
}

