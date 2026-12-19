import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { ensureFileRef } from '../../providers/custom/custom-endpoint-upload'
import type { PreparedMask } from '../../providers/types'
import { readMaskPng } from './image'

export interface MaskWire {
  index: number
  image_index: number
  url: string
  prompt?: string
  ref_index?: number
}

interface MaskUploadItem {
  index: number
  bytes: Buffer
  prompt: string | null
  refIndex: number | null
}

interface MaskUploadParams {
  endpoint: CustomEndpoint
  masks: MaskUploadItem[]
  signal: AbortSignal
}

interface PngRefParams {
  endpoint: CustomEndpoint
  bytes: Buffer
  signal: AbortSignal
}

interface MaskSizeParams {
  mask: Buffer
  width: number
  height: number
}

interface MaskPngParams {
  endpoint: CustomEndpoint
  masks: readonly PreparedMask[]
  size: PixelSize | null
  signal: AbortSignal
}

const IMAGE_INDEX = 1
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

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

function ensurePngRef(params: PngRefParams): Promise<string> {
  const { endpoint, bytes, signal } = params

  return ensureFileRef({ endpoint, bytes, mime: 'image/png', ext: 'png', signal })
}

/**
 * Sends every mask as a PNG upload ref, in `index` order.
 */
export async function uploadMaskRefs(params: MaskUploadParams): Promise<MaskWire[]> {
  const { endpoint, masks, signal } = params

  return Promise.all(
    masks.map(async (mask) => {
      const url = await ensurePngRef({ endpoint, bytes: mask.bytes, signal })
      const wire: MaskWire = { index: mask.index, image_index: IMAGE_INDEX, url }

      if (!isNil(mask.prompt)) {
        wire.prompt = mask.prompt
      }

      if (!isNil(mask.refIndex)) {
        wire.ref_index = mask.refIndex
      }

      return wire
    }),
  )
}

/**
 * Decodes, size-checks and uploads mask PNG data URLs for one image.
 */
export async function maskWireFromPngs(params: MaskPngParams): Promise<MaskWire[]> {
  const { endpoint, masks, size, signal } = params

  const buffers = masks.map((mask) => {
    return decodeMaskDataUrl(mask.dataUrl)
  })

  if (!isNil(size)) {
    await Promise.all(
      buffers.map((mask) => {
        return assertMaskSize({ mask, width: size.width, height: size.height })
      }),
    )
  }

  return uploadMaskRefs({
    endpoint,
    masks: buffers.map((bytes, index) => {
      const prepared = masks[index]

      return {
        index: index + 1,
        bytes,
        prompt: prepared?.prompt ?? null,
        refIndex: prepared?.refIndex ?? null,
      }
    }),
    signal,
  })
}
