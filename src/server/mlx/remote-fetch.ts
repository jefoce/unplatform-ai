import 'server-only'

import { isNil } from 'lodash-es'

import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'

const MAX_REDIRECTS = 3

/** One site models come from: its name for errors, its key and the hosts it may send us to. */
export interface RemoteSite {
  name: string
  authHeaders: (url: string) => Promise<Dict<string>>
  isAllowedHost: (host: string) => boolean
}

interface RemoteFetchParams {
  url: string
  headers: Dict<string>
  signal: AbortSignal
  site: RemoteSite
}

/** Follows redirects by hand, so a site can never send the app to another host. */
export async function remoteFetch(params: RemoteFetchParams): Promise<Response> {
  const { headers, signal, site } = params
  let current = params.url

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    assertHost(current, site)

    const auth = await site.authHeaders(current)

    const response = await fetch(current, {
      headers: { ...headers, ...auth },
      redirect: 'manual',
      cache: 'no-store',
      signal,
    }).catch(() => {
      throw new HttpError(502, `Could not reach ${site.name}`)
    })

    const location = response.headers.get('location')

    if (response.status < 300 || response.status >= 400 || isNil(location)) {
      return response
    }

    await response.body?.cancel()
    current = new URL(location, current).href
  }

  throw new HttpError(502, `${site.name} redirected too many times`)
}

export function assertRemoteOk(response: Response, site: RemoteSite): void {
  if (response.status === 429) {
    throw new HttpError(429, `${site.name} is limiting requests. Try again in a few minutes.`)
  }

  if (!response.ok) {
    throw new HttpError(502, `${site.name} answered with status ${response.status}`)
  }
}

interface ReadOptions {
  site: RemoteSite
  maxBytes: number
}

export async function readRemoteText(response: Response, options: ReadOptions): Promise<string> {
  return (await readRemoteBytes(response, options)).toString('utf8')
}

/** Stops at the limit, whatever length the site named. */
export async function readRemoteBytes(response: Response, options: ReadOptions): Promise<Buffer> {
  const { site, maxBytes } = options
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  if (isNil(reader)) {
    return Buffer.alloc(0)
  }

  for (;;) {
    const { done: isDone, value } = await reader.read()

    if (isDone) {
      return Buffer.concat(chunks)
    }

    total += value.length

    if (total > maxBytes) {
      await reader.cancel()

      throw new HttpError(502, `${site.name} sent an answer that is too large`)
    }

    chunks.push(value)
  }
}

function assertHost(value: string, site: RemoteSite): void {
  const url = new URL(value)

  if (url.protocol !== 'https:' || !site.isAllowedHost(url.hostname)) {
    throw new HttpError(502, `${site.name} redirected to a host the app does not allow`)
  }
}
