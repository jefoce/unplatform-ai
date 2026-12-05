import 'server-only'

import { FETCH_TIMEOUTS } from '@/core/constants'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { customRequest, requestHeaders } from './http'

export interface CustomResultParams {
  endpoint: CustomEndpoint
  url: string
  signal?: AbortSignal
}

/**
 * Reads a job result from the endpoint origin. Any other host is rejected.
 */
export async function fetchCustomResultBuffer(params: CustomResultParams): Promise<Buffer> {
  const { endpoint, url, signal } = params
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
  })

  if (!res.ok) {
    throw new Error(`Tool result download failed (${res.status})`)
  }

  return Buffer.from(await res.arrayBuffer())
}
