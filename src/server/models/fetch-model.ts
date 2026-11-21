import 'server-only'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'

import { ModelError } from './errors'
import { assertModelRedirectUrl, assertModelUrl } from './urls'

const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

interface FetchModelParams {
  url: string
  headers: Headers
  fetcher: typeof fetch
  signal?: AbortSignal
}

/**
 * Follows redirects by hand so every hop stays on a Hugging Face host.
 */
export async function fetchModelUrl(params: FetchModelParams): Promise<Response> {
  const { headers, fetcher, signal } = params
  let url = params.url

  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt += 1) {
    if (attempt === 0) {
      assertModelUrl(url)
    } else {
      assertModelRedirectUrl(url)
    }

    const response = await request({ url, headers, fetcher, signal })

    if (!REDIRECT_STATUSES.has(response.status)) {
      return response
    }

    const location = response.headers.get('location')

    if (isNil(location)) {
      throw new ModelError('host', 'Model redirect has no location')
    }

    await response.body?.cancel()
    url = new URL(location, url).toString()
  }

  throw new ModelError('host', 'Too many model redirects')
}

async function request(params: FetchModelParams): Promise<Response> {
  const { url, headers, fetcher, signal } = params
  const timeout = AbortSignal.timeout(FETCH_TIMEOUTS.content)
  let combined = timeout

  if (!isNil(signal)) {
    combined = AbortSignal.any([timeout, signal])
  }

  try {
    return await fetcher(url, {
      headers,
      redirect: 'manual',
      signal: combined,
    })
  } catch {
    throw new ModelError('network', 'Could not reach the model host')
  }
}
