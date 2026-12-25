import 'server-only'

import {
  CUSTOM_TOOL_IMAGE_MAX_BYTES,
  CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES,
  FETCH_TIMEOUTS,
} from '@/core/constants'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { readCappedBody } from '../../media/read-capped-body'
import { customRequest, providerErrorFromResponse, requestHeaders } from './http'

const MAX_BYTES = {
  image: CUSTOM_TOOL_IMAGE_MAX_BYTES,
  video: CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES,
} as const

export interface CustomResultParams {
  endpoint: CustomEndpoint
  url: string
  kind: 'image' | 'video'
  signal?: AbortSignal
}

/**
 * Reads a job result from the endpoint origin. Any other host is rejected.
 */
export async function fetchCustomResultBuffer(params: CustomResultParams): Promise<Buffer> {
  const { endpoint, url, kind, signal } = params
  const target = new URL(url)
  const base = new URL(endpoint.baseUrl)

  if (target.origin !== base.origin) {
    throw new Error('Tool result host is not allowed')
  }

  const prefix = `${base.pathname.replace(/\/$/, '')}/upai`

  let pathname = target.pathname

  if (pathname.startsWith(`${prefix}/`)) {
    pathname = pathname.slice(prefix.length)
  }

  const res = await customRequest({
    endpoint,
    path: `${pathname}${target.search}`,
    init: { headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.content,
    phase: 'after_submit',
  })

  if (!res.ok) {
    throw await providerErrorFromResponse(res)
  }

  return readCappedBody(res, MAX_BYTES[kind])
}
