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

interface ReadTextOptions {
  site: RemoteSite
  maxBytes: number
}

export async function readRemoteText(
  response: Response,
  options: ReadTextOptions,
): Promise<string> {
  const { site, maxBytes } = options
  const declared = Number(response.headers.get('content-length') ?? 0)

  if (declared > maxBytes) {
    await response.body?.cancel()

    throw new HttpError(502, `${site.name} sent an answer that is too large`)
  }

  const text = await response.text()

  if (text.length > maxBytes) {
    throw new HttpError(502, `${site.name} sent an answer that is too large`)
  }

  return text
}

function assertHost(value: string, site: RemoteSite): void {
  const url = new URL(value)

  if (url.protocol !== 'https:' || !site.isAllowedHost(url.hostname)) {
    throw new HttpError(502, `${site.name} redirected to a host the app does not allow`)
  }
}
