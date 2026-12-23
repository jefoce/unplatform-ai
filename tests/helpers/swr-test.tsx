import type { ReactNode } from 'react'
import { SWRConfig, type SWRConfiguration } from 'swr'
import { vi } from 'vitest'

const PICKER_RESPONSES = new Map<string, unknown>([
  ['/api/folders', []],
  ['/api/images', { items: [], nextCursor: null, activeCount: 0 }],
  ['/api/videos', { items: [], nextCursor: null, activeCount: 0 }],
  ['/api/uploads', []],
])

const SWR_TEST_CONFIG: SWRConfiguration = {
  provider: () => {
    return new Map()
  },
  shouldRetryOnError: false,
}

interface SwrTestProviderProps {
  children: ReactNode
}

/**
 * Reads the URL string from a fetch input.
 */
function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input
  }

  if (input instanceof URL) {
    return input.toString()
  }

  return input.url
}

/**
 * Stubs every request the media picker tabs make with minimal empty results.
 */
export function installPickerFetchStub(): void {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const { pathname } = new URL(requestUrl(input), 'http://localhost')
    const body = PICKER_RESPONSES.get(pathname) ?? { error: 'Not mocked' }
    const status = PICKER_RESPONSES.has(pathname) ? 200 : 404

    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
}

/**
 * Isolated SWR cache that stops retry timers from outliving the test DOM.
 */
export function SwrTestProvider(props: SwrTestProviderProps) {
  const { children } = props

  return <SWRConfig value={SWR_TEST_CONFIG}>{children}</SWRConfig>
}
