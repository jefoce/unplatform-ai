import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import type { MaskWire } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { assertMaskSize, decodeMaskDataUrl, IMAGE_INDEX } from '../../media/mask-wire'
import type { PreparedMask } from '../types'
import { ensureFileRef } from './custom-endpoint-upload'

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

interface MaskPngParams {
  endpoint: CustomEndpoint
  masks: readonly PreparedMask[]
  size: PixelSize | null
  signal: AbortSignal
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
