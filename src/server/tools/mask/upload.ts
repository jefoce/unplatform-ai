import 'server-only'

import { createHash } from 'node:crypto'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import type { PixelSize } from '@/core/media/geometry'
import { UpaiUploadSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { endpointResponseError } from '../../jobs/custom-endpoint-errors'
import { getEndpointToken } from '../../providers/custom/endpoint-source'
import { customRequest, readCustomJson, requestHeaders } from '../../providers/custom/http'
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

async function ensurePngRef(params: PngRefParams): Promise<string> {
  const { endpoint, bytes, signal } = params
  const sha256 = createHash('sha256').update(bytes).digest('hex')

  const maxUploadBytes = endpoint.lastHealth?.maxUploadBytes ?? 0

  if (maxUploadBytes > 0 && bytes.length > maxUploadBytes) {
    throw new Error('Mask is larger than the endpoint upload limit')
  }

  const head = await customRequest({
    endpoint,
    path: `/api/v1/uploads/${sha256}`,
    init: { method: 'HEAD', headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.meta,
  })

  if (head.status === 200) {
    return `upai-upload:${sha256}`
  }

  if (head.status !== 404) {
    throw await endpointError(head, endpoint)
  }

  const form = new FormData()

  form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), `${sha256}.png`)

  const res = await customRequest({
    endpoint,
    path: '/api/v1/uploads',
    init: { method: 'POST', body: form, headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.submit,
  })

  if (res.status !== 201) {
    throw await endpointError(res, endpoint)
  }

  const parsed = UpaiUploadSchema.safeParse(await readCustomJson(res))

  if (!parsed.success) {
    throw new Error('Upload response is not upai/1')
  }

  return parsed.data.ref
}

async function endpointError(res: Response, endpoint: CustomEndpoint): Promise<Error> {
  return endpointResponseError({
    status: res.status,
    error: null,
    isMissingToken: isNil(getEndpointToken(endpoint.id)),
  })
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
