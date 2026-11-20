import 'server-only'

import { createHash } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { UpaiUploadSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { endpointResponseError } from '../../jobs/custom-endpoint-errors'
import { getEndpointToken } from '../../providers/custom/endpoint-source'
import { customRequest, readCustomJson, requestHeaders } from '../../providers/custom/http'
import { readMaskPng } from './image'

export interface MaskWire {
  index: number
  image_index: number
  url: string
}

interface MaskUploadItem {
  index: number
  file: string
}

interface MaskUploadParams {
  endpoint: CustomEndpoint
  masks: MaskUploadItem[]
  signal: AbortSignal
}

interface PngRefParams {
  endpoint: CustomEndpoint
  file: string
  signal: AbortSignal
}

interface MaskSizeParams {
  mask: Buffer
  width: number
  height: number
}

const IMAGE_INDEX = 1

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

async function ensurePngRef(params: PngRefParams): Promise<string> {
  const { endpoint, file, signal } = params
  const bytes = await fs.readFile(file)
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

  form.append('file', await openAsBlob(file, { type: 'image/png' }), path.basename(file))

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
      const url = await ensurePngRef({ endpoint, file: mask.file, signal })

      return { index: mask.index, image_index: IMAGE_INDEX, url }
    }),
  )
}
